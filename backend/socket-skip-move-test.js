const { io } = require("socket.io-client");

const socket = io("http://localhost:3000", {
  reconnectionAttempts: 5,
  transports: ["websocket"],
  timeout: 10000,
});

let currentGameId = null;
let lastDiceValue = null;
let testsPassed   = 0;
let testsFailed   = 0;

function pass(testName) {
  console.log(`✅ PASS: ${testName}`);
  testsPassed++;
}

function fail(testName, reason) {
  console.log(`❌ FAIL: ${testName} — ${reason}`);
  testsFailed++;
}

function summary() {
  console.log(`\n=============================`);
  console.log(`Tests passed: ${testsPassed}`);
  console.log(`Tests failed: ${testsFailed}`);
  console.log(`=============================\n`);
  socket.disconnect();
}

// -----------------------------------------------------------------------
// TEST 1 — Player has NO valid moves and skips successfully
// Setup: Alice rolls a non-6, all pieces are in BASE → no valid move
// Expected: move_skipped received, turn advances to Bob
// -----------------------------------------------------------------------
function runTest1() {
  console.log("\n--- TEST 1: Skip when no valid move exists ---");

  const gameConfig = {
    noSafeSpace:         false,
    friendlyFire:        false,
    restrictedMovements: false,
    randomEvents:        false,
    playerNames:         ["Alice", "Bob"],
    numOfAiPlayers:      0,
    gameFormat:          "1v1",
    mode:                "online",
    level:               0,
  };

  socket.emit("create_game", gameConfig);
}

// -----------------------------------------------------------------------
// TEST 2 — Player HAS a valid move but tries to skip anyway
// Setup: Alice rolls a 6, piece can exit BASE → valid move exists
// Expected: error received with reason about valid move existing
// -----------------------------------------------------------------------
function runTest2(gameId) {
  console.log("\n--- TEST 2: Skip when valid move exists ---");
  currentGameId = gameId;

  const gameConfig = {
    noSafeSpace:         false,
    friendlyFire:        false,
    restrictedMovements: false,
    randomEvents:        false,
    playerNames:         ["Alice", "Bob"],
    numOfAiPlayers:      0,
    gameFormat:          "1v1",
    mode:                "online",
    level:               0,
  };

  socket.emit("create_game", gameConfig);
}

// -----------------------------------------------------------------------
// State machine — track which test is running
// -----------------------------------------------------------------------
let currentTest     = 1;
let test1GameId     = null;
let test1Phase      = "awaiting_game_created"; // phases: awaiting_game_created → awaiting_game_state → awaiting_dice_rolled → awaiting_skip
let test2GameId     = null;
let test2Phase      = "awaiting_game_created";
let test2DiceValue  = null;

// -----------------------------------------------------------------------
// Socket events
// -----------------------------------------------------------------------

socket.on("connect", () => {
  console.log("Connected:", socket.id);
  runTest1();
});

socket.on("connect_error", (err) => {
  console.error("Connection error:", err.message);
});

socket.on("game_created", (data) => {
  console.log("game_created:", data.gameId);

  if (currentTest === 1 && test1Phase === "awaiting_game_created") {
    test1GameId  = data.gameId;
    test1Phase   = "awaiting_game_state";
    socket.emit("join_game", test1GameId);
    return;
  }

  if (currentTest === 2 && test2Phase === "awaiting_game_created") {
    test2GameId  = data.gameId;
    test2Phase   = "awaiting_game_state";
    socket.emit("join_game", test2GameId);
    return;
  }
});

socket.on("game_state", (snapshot) => {
  console.log("game_state received, current player:", snapshot.currentPlayerName);

  // -----------------------------------------------------------------------
  // Test 1 — roll a non-6 so Alice has no valid moves (all pieces in BASE)
  // -----------------------------------------------------------------------
  if (currentTest === 1 && test1Phase === "awaiting_game_state") {
    test1Phase = "awaiting_dice_rolled";
    console.log("Test 1: Rolling dice for Alice (expecting non-6)...");
    socket.emit("roll_dice", test1GameId, "Alice");
    return;
  }

  // -----------------------------------------------------------------------
  // Test 2 — game_state received after join, roll dice
  // -----------------------------------------------------------------------
  if (currentTest === 2 && test2Phase === "awaiting_game_state") {
    test2Phase = "awaiting_dice_rolled";
    console.log("Test 2: Rolling dice for Alice (expecting 6)...");
    socket.emit("roll_dice", test2GameId, "Alice");
    return;
  }

  // -----------------------------------------------------------------------
  // Test 1 — after move_skipped, game_state broadcast received
  // Verify turn has advanced to Bob
  // -----------------------------------------------------------------------
  if (currentTest === 1 && test1Phase === "awaiting_game_state_after_skip") {
    if (snapshot.currentPlayerName === "Bob") {
      pass("Test 1 — game_state broadcast after skip shows Bob's turn");
    } else {
      fail("Test 1 — game_state broadcast", `Expected Bob's turn, got ${snapshot.currentPlayerName}`);
    }

    // Move to test 2
    currentTest = 2;
    runTest2(test1GameId);
    return;
  }
});

socket.on("dice_rolled", (payload) => {
  console.log("dice_rolled:", payload.diceValue, "for", payload.playerName);
  lastDiceValue = payload.diceValue;

  // -----------------------------------------------------------------------
  // Test 1 — check if dice allows any move
  // If dice is 6, Alice CAN move — skip would fail — reroll by recreating game
  // If dice is non-6 and all pieces in BASE → no valid move → skip
  // -----------------------------------------------------------------------
  if (currentTest === 1 && test1Phase === "awaiting_dice_rolled") {
    if (payload.diceValue === 6) {
      // 6 means Alice can exit BASE — skip will fail — restart test 1
      console.log("Test 1: Got 6, need non-6. Restarting test 1...");
      test1Phase = "awaiting_game_created";
      const gameConfig = {
        noSafeSpace: false, friendlyFire: false,
        restrictedMovements: false, randomEvents: false,
        playerNames: ["Alice", "Bob"], numOfAiPlayers: 0,
        gameFormat: "1v1", mode: "online", level: 0,
      };
      socket.emit("create_game", gameConfig);
      return;
    }

    // Non-6 roll, all pieces in BASE → no valid move → skip
    test1Phase = "awaiting_skip";
    console.log(`Test 1: Rolled ${payload.diceValue}, all pieces in BASE — attempting skip...`);
    socket.emit("skip_move", test1GameId, "Alice");
    return;
  }

  // -----------------------------------------------------------------------
  // Test 2 — check if dice is 6 so Alice has a valid move
  // If not 6, no valid move exists — skip would succeed — restart
  // -----------------------------------------------------------------------
  if (currentTest === 2 && test2Phase === "awaiting_dice_rolled") {
    if (payload.diceValue !== 6) {
      // Non-6, Alice cannot exit BASE — skip would succeed — restart test 2
      console.log("Test 2: Got non-6, need 6. Restarting test 2...");
      test2Phase = "awaiting_game_created";
      const gameConfig = {
        noSafeSpace: false, friendlyFire: false,
        restrictedMovements: false, randomEvents: false,
        playerNames: ["Alice", "Bob"], numOfAiPlayers: 0,
        gameFormat: "1v1", mode: "online", level: 0,
      };
      socket.emit("create_game", gameConfig);
      return;
    }

    // Rolled 6 — Alice has a valid move — attempting skip should fail
    test2Phase = "awaiting_skip_rejection";
    test2DiceValue = payload.diceValue;
    console.log("Test 2: Rolled 6, Alice has valid move — attempting skip (should be rejected)...");
    socket.emit("skip_move", test2GameId, "Alice");
    return;
  }
});

socket.on("move_skipped", (payload) => {
  console.log("move_skipped received:", payload.playerName);

  // -----------------------------------------------------------------------
  // Test 1 — skip succeeded correctly
  // -----------------------------------------------------------------------
  if (currentTest === 1 && test1Phase === "awaiting_skip") {
    if (payload.playerName === "Alice") {
      pass("Test 1 — move_skipped received correctly for Alice");
    } else {
      fail("Test 1 — move_skipped player name", `Expected Alice, got ${payload.playerName}`);
    }

    if (payload.snapshot) {
      pass("Test 1 — snapshot included in move_skipped");
    } else {
      fail("Test 1 — snapshot missing from move_skipped", "snapshot is undefined");
    }

    // Wait for game_state broadcast to confirm turn advanced
    test1Phase = "awaiting_game_state_after_skip";
    return;
  }

  // -----------------------------------------------------------------------
  // Test 2 — skip should NOT have succeeded here
  // -----------------------------------------------------------------------
  if (currentTest === 2 && test2Phase === "awaiting_skip_rejection") {
    fail("Test 2 — skip should have been rejected but move_skipped was received", "");
    summary();
    return;
  }
});

socket.on("error", (payload) => {
  console.log("error received:", payload.reason);

  // -----------------------------------------------------------------------
  // Test 2 — skip correctly rejected because valid move exists
  // -----------------------------------------------------------------------
  if (currentTest === 2 && test2Phase === "awaiting_skip_rejection") {
    if (
      payload.reason.includes("valid move") ||
      payload.reason.includes("Cannot skip")
    ) {
      pass("Test 2 — skip correctly rejected when valid move exists");
      pass(`Test 2 — rejection reason is descriptive: "${payload.reason}"`);
    } else {
      fail("Test 2 — rejection reason unexpected", payload.reason);
    }

    summary();
    return;
  }

  // Unexpected error in any other phase
  console.error("Unexpected error:", payload.reason);
  fail(`Unexpected error in test ${currentTest} phase ${currentTest === 1 ? test1Phase : test2Phase}`, payload.reason);
  summary();
});

socket.on("disconnect", (reason) => {
  console.log("Disconnected:", reason);
  process.exit(testsFailed > 0 ? 1 : 0);
});
const { io } = require("socket.io-client");

let currentGameId = null;
let currentSnapshot = null;
let lastDiceValue = null;

const socket = io("http://localhost:3000", {
  reconnectionAttempts: 5,
  transports: ["websocket"],
  timeout: 10000,
});

socket.on("connect", () => {
  console.log("Connected to backend socket", socket.id);

  const gameConfig = {
    noSafeSpace: false,
    friendlyFire: false,
    restrictedMovements: false,
    randomEvents: false,
    playerNames: ["Alice", "Bob"],
    numOfAiPlayers: 0,
    gameFormat: "1v1",
    mode: "online",
    level: 0,
  };

  console.log("Emitting create_game", gameConfig);
  socket.emit("create_game", gameConfig, (ack) => {
    console.log("create_game acknowledgement", ack);
  });
});

socket.on("connect_error", (err) => {
  console.error("connect_error", err.message || err);
});

socket.on("connect_timeout", () => {
  console.error("connect_timeout");
});

socket.on("reconnect_attempt", (count) => {
  console.log("reconnect_attempt", count);
});

socket.on("reconnect_failed", () => {
  console.error("reconnect_failed");
});

socket.on("game_created", (data) => {
  console.log("game_created", data);
  currentGameId = data?.gameId;
  if (currentGameId) {
    console.log("Joining created game", currentGameId);
    socket.emit("join_game", currentGameId, (ack) => {
      console.log("join_game acknowledgement", ack);
    });
  }
});

socket.on("game_state", (snapshot) => {
  console.log("game_state", snapshot);
  currentSnapshot = snapshot;
  
  // After receiving game state, roll dice
  if (currentGameId) {
    console.log("\nEmitting roll_dice for Alice");
    socket.emit("roll_dice", currentGameId, "Alice", (ack) => {
      console.log("roll_dice acknowledgement", ack);
    });
  }
});

socket.on("dice_rolled", (payload) => {
  console.log("dice_rolled", payload);
  lastDiceValue = payload?.diceValue;
  currentSnapshot = payload?.snapshot;
  
  // After dice is rolled, move a piece
  if (currentGameId && lastDiceValue) {
    console.log("\nEmitting move_piece for Alice, pieceId: 0");
    socket.emit("move_piece", currentGameId, {
      currentPlayerTurn: "Alice",
      diceValue: lastDiceValue,
      pieceId: 0,
    }, (ack) => {
      console.log("move_piece acknowledgement", ack);
    });
  }
});

socket.on("move_accepted", (payload) => {
  console.log("move_accepted", payload);
  
  // After move accepted, disconnect
  setTimeout(() => {
    console.log("\nDisconnecting after move accepted");
    socket.disconnect();
  }, 1000);
});

socket.on("move_rejected", (payload) => {
  console.log("move_rejected", payload);
  socket.disconnect();
});

socket.on("game_over", (payload) => {
  console.log("game_over", payload);
  socket.disconnect();
});

socket.on("error", (err) => {
  console.error("socket error", err);
});

socket.on("disconnect", (reason) => {
  console.log("Disconnected from backend", reason);
  process.exit(0);
});

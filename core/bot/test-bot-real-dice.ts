#!/usr/bin/env ts-node
/**
 * Test bot with REAL dice rolling (no controlled sequence).
 * This proves the bot works with actual randomness.
 * Run with: npx ts-node bot/test-bot-real-dice.ts
 */

import { SimpleBot } from "./SimpleBot";
import { DiceAdapter } from "./DiceAdapter";
import { MoveExecutor } from "./MoveExecutor";
import { GameEngine, type GameEngineConfig } from "../models/GameEngine";
import { PlayerColor } from "../models/types";

async function main() {
  console.log("=".repeat(50));
  console.log("🎲 Ludo Bot - REAL DICE Test");
  console.log("=".repeat(50));
  
  // Create REAL dice adapter (uses actual random dice)
  const realDice = new DiceAdapter();
  
  // Create GameEngine with real dice
  const config: GameEngineConfig = {
    noSafeSpace: false,
    friendlyFire: true,
    restrictedMovements: false,
    randomEvents: false,
    playerNames: ["Bot-Red", "Player-Blue", "Player-Green", "Player-Yellow"],
    numOfAiPlayers: 0,
    playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow]
  };
  
  const gameEngine = new GameEngine(
    "real-dice-test",
    config,
    realDice,
    {
      saveInitialState: async () => {},
      saveStateAfterRoll: async () => {},
      saveStateAfterMove: async () => {},
      markGameEnded: async () => {},
      loadLatestState: async () => null
    },
    () => {}
  );
  
  const board = gameEngine.getBoard();
  const moveExecutor = new MoveExecutor(gameEngine);
  const bot = new SimpleBot(realDice, board, moveExecutor, PlayerColor.Red);
  
  console.log("\n🤖 Bot initialized with REAL dice service\n");
  
  // Test 1: Roll real dice 10 times
  console.log("📊 Rolling real dice 10 times:");
  for (let i = 1; i <= 10; i++) {
    const roll = await bot.rollDice();
    console.log(`  Roll ${i}: ${roll}`);
  }
  
  // Test 2: Try to exit BASE (need 6)
  console.log("\n♟️  Attempting to exit BASE (rolling until we get 6)...");
  
  let attempts = 0;
  let diceValue = 0;
  const maxAttempts = 30;
  
  while (diceValue !== 6 && attempts < maxAttempts) {
    attempts++;
    // Roll through GameEngine (required to set lastDiceValue)
    diceValue = await gameEngine.rollDice("Bot-Red");
    console.log(`  Attempt ${attempts}: Rolled ${diceValue}${diceValue === 6 ? ' 🎉' : ''}`);
  }
  
  if (diceValue !== 6) {
    console.log(`\n⚠️  Stopped after ${maxAttempts} attempts without rolling 6`);
    return;
  }
  
  console.log(`\n✅ Got 6 after ${attempts} attempts!`);
  
  // Choose figure and move
  const figureId = bot.chooseAnyFigure();
  if (figureId === null) {
    console.log("❌ No figures available");
    return;
  }
  
  const myFigures = bot.getMyFigures();
  const figure = myFigures.find(f => f.id === figureId);
  
  console.log(`\n🎯 Moving figure #${figureId} (${figure?.currentTileId})`);
  
  // Bot makes the move (uses same dice value from engine)
  const result = await bot.makeMove("Bot-Red", diceValue, figureId);
  
  if (result.valid) {
    console.log(`✅ Move successful!`);
    console.log(`   From: ${result.delta?.movedFigure.fromTileId}`);
    console.log(`   To:   ${result.delta?.movedFigure.toTileId}`);
    
    // Verify board state
    const occupants = board.getOccupants(result.delta!.movedFigure.toTileId);
    const figureMoved = occupants.some(f => f.id === figureId);
    console.log(`   ✅ Figure verified on destination: ${figureMoved}`);
  } else {
    console.log(`❌ Move failed: ${result.reason}`);
  }
  
  console.log("\n✨ Real dice test complete!\n");
}

main().catch(console.error);

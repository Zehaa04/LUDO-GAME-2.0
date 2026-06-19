import { SimpleBot } from "./SimpleBot";
import { DiceAdapter } from "./DiceAdapter";
import { Board } from "../models/Board";
import { PlayerColor } from "../models/types";
import { MoveExecutor } from "./MoveExecutor";
import { Figure } from "../models/Figure";
import { FigureState } from "../models/types";
import { GameEngine, type GameEngineConfig } from "../models/GameEngine";
import { IDiceService } from "../ports/IDiceService";

/**
 * Test runner for the SimpleBot.
 * Separate from the bot class itself - follows separation of concerns.
 */
export class BotTester {
  private bot: SimpleBot;
  private gameEngine: GameEngine;
  private readonly diceForTest: ControlledDiceService;
  private readonly BOT_COLOR = PlayerColor.Red; // Bot plays as Red
  private readonly BOT_NAME = "Bot-Red";

  constructor() {
    // Create controlled dice service for testing
    this.diceForTest = new ControlledDiceService();
    
    // Set dice sequence: first 5 rolls for test, then 6 for move test
    this.diceForTest.setSequence([5, 3, 6, 2, 4, 6]);
    
    // Create real GameEngine first
    const config: GameEngineConfig = {
      noSafeSpace: false,
      friendlyFire: true,
      restrictedMovements: false,
      randomEvents: false,
      playerNames: [this.BOT_NAME, "Player-Blue", "Player-Green", "Player-Yellow"],
      numOfAiPlayers: 0,
      playerColors: [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow]
    };
    
    this.gameEngine = new GameEngine(
      "test-game-001",
      config,
      this.diceForTest,
      {
        saveInitialState: async () => {},
        saveStateAfterRoll: async () => {},
        saveStateAfterMove: async () => {},
        markGameEnded: async () => {},
        loadLatestState: async () => null
      },
      () => {} // onGameEnd callback
    );
    
    // Get the REAL board from GameEngine (where figures are already placed)
    const board = this.gameEngine.getBoard();
    
    console.log("🎯 GameEngine initialized with 4 figures per color in BASE tiles\n");
    
    // Use move executor that calls GameEngine
    const moveExecutor = new MoveExecutor(this.gameEngine);
    this.bot = new SimpleBot(this.diceForTest, board, moveExecutor, this.BOT_COLOR);
  }

  private async testDiceRolling(): Promise<void> {
    console.log("\n🎲 Testing dice rolling:\n");
    
    console.log("Rolling dice 5 times with controlled sequence:");
    for (let i = 1; i <= 5; i++) {
      const diceValue = await this.bot.rollDice();
      console.log(`  Roll ${i}: ${diceValue}`);
    }
  }

  async runAllTests(): Promise<void> {
    console.log("=".repeat(50));
    console.log("🤖 Ludo Bot - Terminal Test");
    console.log("=".repeat(50));

    await this.testDiceRolling();
    await this.testBoardReading();
    await this.testFigureOwnership();
    
    // Dice sequence is [5, 3, 6, 2, 4, 6]
    // testDiceRolling consumed first 5 rolls (5,3,6,2,4)
    // Next roll will be 6 (perfect for exiting BASE!)
    
    await this.testMoveSelection();
    await this.testDistanceCalculation();

    console.log("\n✨ All tests complete!\n");
  }

  private async testBoardReading(): Promise<void> {
    console.log("\n📋 Testing board reader:\n");
    
    const boardReader = this.bot.getBoardReader();
    let tileCount = 0;
    
    // Read all track tiles
    for (let i = 0; i < 52; i++) {
      const tileId = `TRACK_${i}`;
      const tile = boardReader.getTile(tileId);
      if (tile) {
        tileCount++;
        const occupants = boardReader.getOccupants(tileId);
        console.log(`  - ${tileId}: Type=${tile.type}, Occupants=${occupants.length}`);
      }
    }
    console.log(`✅ Board accessible - tested ${tileCount} tiles`);
    
    // Also show home tiles for each color
    console.log("\n📋 Home tiles:");
    const colors: PlayerColor[] = [
      PlayerColor.Red,
      PlayerColor.Blue,
      PlayerColor.Green,
      PlayerColor.Yellow
    ];
    
    colors.forEach(color => {
      // Show base tiles (4 per player)
      for (let i = 0; i < 4; i++) {
        const baseId = `${color}_BASE_${i}`;
        const tile = boardReader.getTile(baseId);
        if (tile) {
          const occupants = boardReader.getOccupants(baseId);
          console.log(`  - ${baseId}: Type=${tile.type}, Occupants=${occupants.length}`);
        }
      }
      // Show column and finish tiles
      for (let step = 0; step <= 5; step++) {
        const homeTileId = step === 5 ? `${color}_FINISH` : `${color}_COLUMN_${step}`;
        const tile = boardReader.getTile(homeTileId);
        if (tile) {
          const occupants = boardReader.getOccupants(homeTileId);
          console.log(`  - ${homeTileId}: Type=${tile.type}, Occupants=${occupants.length}`);
        }
      }
    });
  }

  private async testFigureOwnership(): Promise<void> {
    console.log("\n🎯 Testing figure ownership:\n");
    
    const botColor = this.bot.getColor();
    console.log(`Bot color: ${botColor}`);
    
    // Get all figures
    const boardReader = this.bot.getBoardReader();
    const allFigures = boardReader.getAllActiveFigures();
    console.log(`Total figures on board: ${allFigures.length}`);
    
    // Count by color
    const colorCounts: Record<string, number> = {};
    allFigures.forEach(figure => {
      const colorName = figure.color.toString();
      colorCounts[colorName] = (colorCounts[colorName] || 0) + 1;
    });
    
    console.log("\nFigures by color:");
    Object.entries(colorCounts).forEach(([color, count]) => {
      const isBot = color === botColor.toString() ? " (BOT)" : "";
      console.log(`  - ${color}: ${count}${isBot}`);
    });
    
    // Get bot's own figures
    const myFigures = this.bot.getMyFigures();
    console.log(`\n✅ Bot's figures: ${myFigures.length}`);
    myFigures.forEach(figure => {
      const isMine = this.bot.isMyFigure(figure);
      console.log(`  - Figure #${figure.id}: Color=${figure.color}, Position=${figure.currentTileId}, IsMine=${isMine}`);
    });
    
    // Test isMyFigure with opponent figures
    const opponentFigures = allFigures.filter(f => !this.bot.isMyFigure(f));
    console.log(`\n❌ Opponent figures: ${opponentFigures.length} (cannot be moved by bot)`);
  }

  private async testMoveSelection(): Promise<void> {
    console.log("\n♟️  Testing move selection and execution:\n");
    
    // Roll dice through GameEngine (required before making a move)
    // Need 6 to exit BASE
    const diceValue = await this.gameEngine.rollDice(this.BOT_NAME);
    console.log(`✅ Rolled ${diceValue} through GameEngine`);
    
    if (diceValue !== 6) {
      console.log(`⚠️  Rolled ${diceValue}, cannot exit BASE - need 6!`);
      return;
    }
    
    // Choose a figure to move
    const chosenFigureId = this.bot.chooseAnyFigure();
    
    if (chosenFigureId === null) {
      console.log("\n❌ No figures available to move");
      return;
    }
    
    const myFigures = this.bot.getMyFigures();
    const chosenFigure = myFigures.find(f => f.id === chosenFigureId);
    
    console.log(`\n🎯 Chosen figure: #${chosenFigureId}`);
    if (chosenFigure) {
      console.log(`   Color: ${chosenFigure.color}`);
      console.log(`   Position: ${chosenFigure.currentTileId}`);
    }
    
    // Make the move through bot
    console.log(`\n📍 Executing move...`);
    const moveResult = await this.bot.makeMove(this.BOT_NAME, diceValue, chosenFigureId);
    
    if (moveResult.valid) {
      console.log(`\n✅ Move successful!`);
      if (moveResult.delta) {
        console.log(`   From: ${moveResult.delta.movedFigure.fromTileId}`);
        console.log(`   To:   ${moveResult.delta.movedFigure.toTileId}`);
        console.log(`   Extra roll: ${moveResult.delta.grantsExtraRoll ? "Yes" : "No"}`);
        
        // 🔍 VERIFY: Check board state actually changed
        const destinationTile = this.bot.getBoardReader().getTile(moveResult.delta.movedFigure.toTileId);
        const occupants = this.bot.getBoardReader().getOccupants(moveResult.delta.movedFigure.toTileId);
        console.log(`\n🔍 Board verification:`);
        console.log(`   Tile ${destinationTile?.id} now has ${occupants.length} occupant(s)`);
        
        const figureIsThere = occupants.some(f => f.id === chosenFigureId);
        console.log(`   ✅ Bot's figure is on destination: ${figureIsThere}`);
      }
      
      // Check snapshot if available
      if (moveResult.snapshot) {
        console.log(`\n📊 Game snapshot received:`);
        console.log(`   Current player: ${moveResult.snapshot.currentPlayerName}`);
        console.log(`   Last dice value: ${moveResult.snapshot.lastDiceValue}`);
      }
    } else {
      console.log(`\n❌ Move failed: ${moveResult.reason}`);
      console.log(`   This means the bot tried an ILLEGAL move!`);
    }
  }

  private async testDistanceCalculation(): Promise<void> {
    console.log("\n📏 Testing distance calculation:");
    
    const boardReader = this.bot.getBoardReader();
    const colors: PlayerColor[] = [
      PlayerColor.Red,
      PlayerColor.Blue,
      PlayerColor.Green,
      PlayerColor.Yellow
    ];
    
    colors.forEach(color => {
      const entryTile = boardReader.getEntryTileId(color);
      const steps = boardReader.stepsToFinish(entryTile, color);
      console.log(`  - ${color}: ${steps} steps to finish from entry`);
    });
  }
}

/**
 * Controlled dice service for deterministic testing.
 * Allows setting a sequence of dice rolls.
 */
class ControlledDiceService implements IDiceService {
  private sequence: number[] = [];
  private index = 0;

  setSequence(rolls: number[]): void {
    this.sequence = rolls;
    this.index = 0;
  }

  async roll(): Promise<number> {
    if (this.index >= this.sequence.length) {
      // Cycle back to start if we run out
      this.index = 0;
    }
    const value = this.sequence[this.index++];
    return value;
  }
}

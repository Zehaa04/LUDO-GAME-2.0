import { Game } from "@core/models/Game";
import { SimpleBot } from "@core/bot/SimpleBot";
import { PlayerColor } from "@core/models/types";
import { DiceAdapter } from "../../adapters/out/dice/DiceAdapter";

interface BotInstance {
  playerName: string;
  color: PlayerColor;
  instance: SimpleBot;
}

/**
 * BotService manages AI players in active games.
 * It handles bot lifecycle (add/remove) and automatically executes bot moves when it's their turn.
 */
export class BotService {
  private readonly bots = new Map<string, Map<string, BotInstance>>();
  private readonly thinking = new Set<string>(); // gameId currently being processed

  /**
   * Add a bot to an existing game.
   * Creates a SimpleBot instance and registers it for automatic move execution.
   */
  async addBot(gameId: string, game: Game): Promise<BotInstance> {
    // Register game reference first
    this.registerGame(gameId, game);
    
    const snapshot = game.getSnapshot();
    
    // Find the newly activated AI player (isAI=true but not in our registry yet)
    const aiPlayers = snapshot.players.filter(p => p.isAI);
    
    // Find which AI player is not yet registered
    let targetPlayerName: string | undefined;
    for (const player of aiPlayers) {
      const existingBots = this.bots.get(gameId);
      if (!existingBots || !existingBots.has(player.name)) {
        targetPlayerName = player.name;
        break;
      }
    }

    if (!targetPlayerName) {
      throw new Error("No unregistered AI player found in game");
    }

    const playerSnapshot = snapshot.players.find(p => p.name === targetPlayerName);
    if (!playerSnapshot) {
      throw new Error(`Player ${targetPlayerName} not found in game snapshot`);
    }

    // Create bot instance using the game engine
    const gameEngine = (game as any).gameEngine; // Access internal gameEngine
    const diceService = new DiceAdapter();
    
    const botInstance = SimpleBot.createForGame(
      gameEngine,
      playerSnapshot.color as PlayerColor,
      diceService
    );

    const botData: BotInstance = {
      playerName: targetPlayerName,
      color: playerSnapshot.color as PlayerColor,
      instance: botInstance,
    };

    // Initialize map for this game if needed
    if (!this.bots.has(gameId)) {
      this.bots.set(gameId, new Map());
    }
    this.bots.get(gameId)!.set(targetPlayerName, botData);

    console.log(`[BotService] Added bot ${targetPlayerName} to game ${gameId}`);
    return botData;
  }

  /**
   * Remove a bot from a game.
   */
  removeBot(gameId: string, playerName: string): void {
    const bots = this.bots.get(gameId);
    if (bots) {
      bots.delete(playerName);
      console.log(`[BotService] Removed bot ${playerName} from game ${gameId}`);
      
      // Clean up empty game entry
      if (bots.size === 0) {
        this.bots.delete(gameId);
      }
    }
  }

  /**
   * Check if a player in a game is managed by this service.
   */
  hasActiveBot(gameId: string, playerName: string): boolean {
    const bots = this.bots.get(gameId);
    return bots?.has(playerName) ?? false;
  }

  /**
   * Called by GameService when turn changes.
   * If the new current player is a bot, automatically execute their move.
   */
  async handleTurnChange(gameId: string, currentPlayerName: string): Promise<void> {
    const bots = this.bots.get(gameId);
    if (!bots) {
      return; // No bots in this game
    }

    const bot = bots.get(currentPlayerName);
    if (!bot) {
      return; // Current player is not a bot
    }

    // Prevent concurrent execution for same game
    if (this.thinking.has(gameId)) {
      console.log(`[BotService] Already processing turn for game ${gameId}, skipping`);
      return;
    }

    this.thinking.add(gameId);

    try {
      console.log(`[BotService] ${currentPlayerName}'s turn in game ${gameId}`);
      await this.executeMoveWithRegistry(gameId, bot);
    } catch (error) {
      console.error(`[BotService] Error executing bot move:`, error);
    } finally {
      this.thinking.delete(gameId);
    }
  }

  /**
   * Use SimpleBot logic to decide on a move and execute it.
   */
  private async decideAndMove(game: Game, bot: BotInstance, diceValue: number): Promise<void> {
    console.log(`[BotService] ${bot.playerName} deciding move with dice=${diceValue}`);

    try {
      // Use SimpleBot's smart decision logic
      const decision = await bot.instance.makeSmartMove(bot.playerName, diceValue);

      if (!decision) {
        // No valid move available - skip turn
        console.log(`[BotService] ${bot.playerName} has no valid moves, skipping turn`);
        await game.skipMove(bot.playerName);
        return;
      }

      console.log(`[BotService] ${bot.playerName} moving piece ${decision.figureId}`);

      // Execute the move
      const result = await game.handleMoveRequest({
        currentPlayerTurn: bot.playerName,
        diceValue: diceValue,
        pieceId: decision.figureId,
      });

      if (!result.valid) {
        console.warn(`[BotService] Invalid move by ${bot.playerName}: ${result.reason}`);
        // Fallback: skip turn
        await game.skipMove(bot.playerName);
      } else {
        console.log(`[BotService] ${bot.playerName} successfully moved piece ${decision.figureId}`);
      }
    } catch (error) {
      console.error(`[BotService] Decision error for ${bot.playerName}:`, error);
      // Fallback: skip turn to prevent game lockup
      try {
        await game.skipMove(bot.playerName);
      } catch (skipError) {
        console.error(`[BotService] Failed to skip turn after error:`, skipError);
      }
    }
  }

  /**
   * Register a game reference for bot execution.
   * Called by GameService when adding a bot.
   */
  private readonly gameRegistry = new Map<string, Game>();

  registerGame(gameId: string, game: Game): void {
    this.gameRegistry.set(gameId, game);
  }

  /**
   * Unregister a game (called when game ends).
   */
  unregisterGame(gameId: string): void {
    this.gameRegistry.delete(gameId);
    this.bots.delete(gameId);
  }

  /**
   * Get game from registry for bot move execution.
   */
  private getGame(gameId: string): Game | undefined {
    return this.gameRegistry.get(gameId);
  }

  /**
   * Execute a bot's move using game registry.
   * Handles both dice rolling (if needed) and piece movement.
   */
  private async executeMoveWithRegistry(gameId: string, bot: BotInstance): Promise<void> {
    const game = this.getGame(gameId);
    if (!game) {
      console.warn(`[BotService] Game ${gameId} not in registry`);
      return;
    }

    const snapshot = game.getSnapshot();

    // Check if game is over
    if (snapshot.isGameOver) {
      console.log(`[BotService] Game ${gameId} is over, not executing bot move`);
      return;
    }

    // Verify it's still bot's turn
    if (snapshot.currentPlayerName !== bot.playerName) {
      console.log(`[BotService] Not ${bot.playerName}'s turn anymore, aborting`);
      return;
    }

    // Check if dice already rolled
    if (!snapshot.lastDiceValue) {
      console.log(`[BotService] ${bot.playerName} rolling dice`);
      try {
        await game.rollDice(bot.playerName);
        const updatedSnapshot = game.getSnapshot();
        if (updatedSnapshot.lastDiceValue) {
          await this.decideAndMove(game, bot, updatedSnapshot.lastDiceValue);
        }
      } catch (error) {
        console.error(`[BotService] Roll failed for ${bot.playerName}:`, error);
      }
      return;
    }

    // Dice already rolled, make move decision
    await this.decideAndMove(game, bot, snapshot.lastDiceValue);
  }
}

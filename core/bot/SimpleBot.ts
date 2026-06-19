import { IBoardReader } from "../ports/IBoardReader";
import { IDiceService } from "../ports/IDiceService";

/**
 * Simple bot that uses ports to interact with the game.
 * Follows hexagonal architecture - isolated and only communicates via interfaces.
 */
export class SimpleBot {
  constructor(
    private readonly diceService: IDiceService,
    private readonly boardReader: IBoardReader
  ) {}

  /**
   * Roll the dice - used during gameplay
   */
  async rollDice(): Promise<number> {
    return await this.diceService.roll();
  }

  /**
   * Get access to the board for reading state
   * Used by the bot to make decisions
   */
  getBoardReader(): IBoardReader {
    return this.boardReader;
  }
}

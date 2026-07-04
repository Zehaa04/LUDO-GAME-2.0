import { IMoveExecutor } from "../ports/IMoveExecutor";
import { MoveRequest, MoveResponse } from "../models/Move";
import { GameEngine } from "../models/GameEngine";

/**
 * Implementation of IMoveExecutor that delegates to GameEngine.
 * This adapter allows the bot to execute moves through the actual game logic.
 */
export class MoveExecutor implements IMoveExecutor {
  constructor(private gameEngine: GameEngine) {}

  async executeMove(request: MoveRequest): Promise<MoveResponse> {
    const response = await this.gameEngine.handleMoveRequest({
      currentPlayerTurn: request.currentPlayerTurn,
      diceValue: request.diceValue,
      pieceId: request.pieceId,
    });

    if (!response.valid) {
      console.error(`[MoveExecutor] invalid move attempt: ${response.reason}`);
      console.error(`   Player: ${request.currentPlayerTurn}, Dice: ${request.diceValue}, Piece: ${request.pieceId}`);
    } else {
      console.debug(`[MoveExecutor] valid move attempt: Player=${request.currentPlayerTurn} Dice=${request.diceValue} Piece=${request.pieceId}`);
    }

    return response;
  }
}

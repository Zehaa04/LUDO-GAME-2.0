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
    // Delegate to GameEngine which validates rules and updates board state
    const response = await this.gameEngine.handleMoveRequest({
      currentPlayerTurn: request.currentPlayerTurn,
      diceValue: request.diceValue,
      pieceId: request.pieceId,  // Already has the correct field name
    });

    if (!response.valid) {
      // Bot tried an illegal move!
      console.error(`❌ Invalid move attempt: ${response.reason}`);
      console.error(`   Player: ${request.currentPlayerTurn}, Dice: ${request.diceValue}, Piece: ${request.pieceId}`);
    }

    return response;
  }
}

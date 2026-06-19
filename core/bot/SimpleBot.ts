import { IBoardReader } from "../ports/IBoardReader";
import { IDiceService } from "../ports/IDiceService";
import { IMoveExecutor } from "../ports/IMoveExecutor";
import { Figure } from "../models/Figure";
import { PlayerColor } from "../models/types";
import { MoveRequest, MoveResponse } from "../models/Move";

export class SimpleBot {
  private readonly botColor: PlayerColor;

  constructor(
    private readonly diceService: IDiceService,
    private readonly boardReader: IBoardReader,
    private readonly moveExecutor: IMoveExecutor,
    color: PlayerColor
  ) {
    this.botColor = color;
  }

  getColor(): PlayerColor {
    return this.botColor;
  }

  async rollDice(): Promise<number> {
    return await this.diceService.roll();
  }

  getBoardReader(): IBoardReader {
    return this.boardReader;
  }

  getMyFigures(): Figure[] {
    const allFigures = this.boardReader.getAllActiveFigures();
    return allFigures.filter(figure => figure.color === this.botColor);
  }

  isMyFigure(figure: Figure): boolean {
    return figure.color === this.botColor;
  }


  async makeMove(currentPlayerName: string, diceValue: number, figureId: number): Promise<MoveResponse> {
    const request: MoveRequest = {
      currentPlayerTurn: currentPlayerName,
      diceValue: diceValue,
      pieceId: figureId
    };
    
    return await this.moveExecutor.executeMove(request);
  }

  /**
   * Choose any available figure to move.
   * Simple strategy: pick the first figure that belongs to the bot.
   * GameEngine will validate if the move is legal.
   * @returns First available figure ID, or null if no figures
   */
  chooseAnyFigure(): number | null {
    const myFigures = this.getMyFigures();
    if (myFigures.length === 0) {
      return null;
    }
    return myFigures[0].id;
  }
}

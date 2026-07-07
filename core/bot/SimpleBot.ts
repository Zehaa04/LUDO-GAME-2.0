import { IBoardReader } from "../ports/IBoardReader";
import { IDiceService } from "../ports/IDiceService";
import { IMoveExecutor } from "../ports/IMoveExecutor";
import { Figure } from "../models/Figure";
import { PlayerColor, TileType } from "../models/types";
import { MoveRequest, MoveResponse } from "../models/Move";
import { GameEngine } from "../models/GameEngine";
import { MoveExecutor } from "./MoveExecutor";

export class SimpleBot {
  private readonly botColor: PlayerColor;
  private readonly diceService: IDiceService;
  private readonly boardReader: IBoardReader;
  private readonly moveExecutor: IMoveExecutor;

  constructor(
    diceService: IDiceService,
    boardReader: IBoardReader,
    moveExecutor: IMoveExecutor,
    color: PlayerColor
  ) {
    this.botColor = color;
    this.diceService = diceService;
    this.boardReader = boardReader;
    this.moveExecutor = moveExecutor;
  }

  static createForGame(gameEngine: GameEngine, botColor: PlayerColor, diceService: IDiceService): SimpleBot {
    const moveExecutor = new MoveExecutor(gameEngine);
    const boardReader = gameEngine.getBoard();
    
    return new SimpleBot(diceService, boardReader, moveExecutor, botColor);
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


  async makeSmartMove(playerName: string, diceValue: number): Promise<{ figureId: number; diceValue: number } | null> {
    let figureId: number | null = null;

    // Priority 1: Capture enemy
    figureId = this.findCaptureOpportunity(diceValue);
    if (figureId !== null && await this.tryMove(playerName, diceValue, figureId)) {
      return { figureId, diceValue };
    }

    // Priority 2: Escape vulnerable figure
    figureId = this.findVulnerableEscape(diceValue);
    if (figureId !== null && await this.tryMove(playerName, diceValue, figureId)) {
      return { figureId, diceValue };
    }

    // Priority 3: Land on safe space
    figureId = this.findSafeSpaceMove(diceValue);
    if (figureId !== null && await this.tryMove(playerName, diceValue, figureId)) {
      return { figureId, diceValue };
    }

    // Priority 4: Exit BASE (only when dice=6)
    if (diceValue === 6) {
      figureId = this.exitFromBase();
      if (figureId !== null && await this.tryMove(playerName, diceValue, figureId)) {
        return { figureId, diceValue };
      }
    }

    // Priority 5: Create blockage
    figureId = this.createBlockage(diceValue);
    if (figureId !== null && await this.tryMove(playerName, diceValue, figureId)) {
      return { figureId, diceValue };
    }

    // Priority 6: Exhaustive fallback. Try every plausible figure before skipping.
    const fallbackMove = await this.tryAnyPotentialMove(playerName, diceValue);
    if (fallbackMove) {
      return fallbackMove;
    }

    // No valid move available - turn is skipped
    return null;
  }

  private async tryMove(
    playerName: string,
    diceValue: number,
    figureId: number,
  ): Promise<boolean> {
    const result = await this.makeMove(playerName, diceValue, figureId);
    return result.valid;
  }

  // ==================== STRATEGY METHODS ====================

  private findCaptureOpportunity(diceValue: number): number | null {
    const myFigures = this.getMyFigures();
    
    for (const figure of myFigures) {
      // Skip figures in BASE - they need separate exit logic
      if (figure.currentTileId.includes('BASE')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      const tile = this.boardReader.getTile(destination);
      if (!tile) continue;

      // Cannot capture on safe spaces
      if (this.isTileSafe(destination)) {
        continue;
      }

      const enemies = tile.currentFigures.filter(f => f.color !== this.botColor);
      if (enemies.length > 0) {
        return figure.id;
      }
    }
    
    return null;
  }

  private findVulnerableEscape(diceValue: number): number | null {
    const myFigures = this.getMyFigures();
    
    for (const figure of myFigures) {
      // Skip figures in BASE - they're already safe
      if (figure.currentTileId.includes('BASE')) {
        continue;
      }

      if (this.isFigureVulnerable(figure)) {
        const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
        if (!destination) continue;

        // Check if move lands on safe space
        const tile = this.boardReader.getTile(destination);
        if (!tile) continue;

        if (this.isTileSafe(destination)) {
          return figure.id;
        }

        // Check if move puts distance from enemies
        const enemiesBehind = this.getEnemiesBehind(figure);
        if (enemiesBehind.length > 0) {
          const newDistance = this.calculateTrackDistance(enemiesBehind[0].currentTileId, destination);
          const oldDistance = this.calculateTrackDistance(enemiesBehind[0].currentTileId, figure.currentTileId);
          
          if (newDistance > oldDistance) {
            return figure.id;
          }
        }
      }
    }
    
    return null;
  }

  private findSafeSpaceMove(diceValue: number): number | null {
    const myFigures = this.getMyFigures();
    
    for (const figure of myFigures) {
      // Skip figures in BASE - they're already safe
      if (figure.currentTileId.includes('BASE')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      if (this.isTileSafe(destination)) {
        return figure.id;
      }
    }
    
    return null;
  }

  private exitFromBase(): number | null {
    const myFigures = this.getMyFigures();
    
    for (const figure of myFigures) {
      if (figure.currentTileId.includes('BASE')) {
        return figure.id;
      }
    }
    
    return null;
  }

  private createBlockage(diceValue: number): number | null {
    const myFigures = this.getMyFigures();
    
    for (const figure of myFigures) {
      // Skip figures in BASE
      if (figure.currentTileId.includes('BASE')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      const tile = this.boardReader.getTile(destination);
      if (!tile) continue;

      // Check if we can form blockage (2+ own figures on same tile)
      const ownFiguresOnTile = tile.currentFigures.filter(f => f.color === this.botColor);
      if (ownFiguresOnTile.length === 1) {
        
        const enemiesBehind = this.getEnemiesBehind(figure);
        if (enemiesBehind.length > 0) {
          return figure.id;
        }
      }
    }
    
    return null;
  }

  private chooseRandomFigure(diceValue: number): number | null {
    const movableFigures = this.getPotentialFigures(diceValue);
    
    if (movableFigures.length === 0) {
      return null;
    }
    
    const randomIndex = Math.floor(Math.random() * movableFigures.length);
    return movableFigures[randomIndex].id;
  }

  private async tryAnyPotentialMove(
    playerName: string,
    diceValue: number,
  ): Promise<{ figureId: number; diceValue: number } | null> {
    const candidates = this.shuffleFigures(this.getPotentialFigures(diceValue));

    for (const figure of candidates) {
      if (await this.tryMove(playerName, diceValue, figure.id)) {
        return { figureId: figure.id, diceValue };
      }
    }

    return null;
  }

  private getPotentialFigures(diceValue: number): Figure[] {
    return this.getMyFigures().filter((figure) => {
      const tileId = figure.currentTileId.toUpperCase();
      if (tileId.includes("FINISH")) {
        return false;
      }
      if (tileId.includes("BASE") && diceValue !== 6) {
        return false;
      }

      return Boolean(
        this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor),
      );
    });
  }

  private shuffleFigures(figures: Figure[]): Figure[] {
    const shuffled = [...figures];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }

    return shuffled;
  }

  // ==================== HELPER METHODS ====================

  private isTileSafe(tileId: string): boolean {
    const tile = this.boardReader.getTile(tileId);
    if (!tile) return false;
    
    return tile.type === TileType.Safe || tile.type === TileType.Column;
  }

  private isFigureVulnerable(figure: Figure): boolean {
    const tile = this.boardReader.getTile(figure.currentTileId);
    if (!tile) return false;

    // Safe spaces and columns are not vulnerable
    if (tile.type === TileType.Safe || tile.type === TileType.Column) {
      return false;
    }

    // Check if enemies are within 6 tiles behind
    const enemiesBehind = this.getEnemiesBehind(figure);
    return enemiesBehind.length > 0;
  }

  private getEnemiesBehind(figure: Figure): Figure[] {
    const allFigures = this.boardReader.getAllActiveFigures();
    const enemies = allFigures.filter(f => f.color !== this.botColor);
    const threats: Figure[] = [];

    for (const enemy of enemies) {
      const distance = this.calculateTrackDistance(enemy.currentTileId, figure.currentTileId);
      
      // Enemy is behind and within 6 tiles
      if (distance > 0 && distance <= 6) {
        threats.push(enemy);
      }
    }

    return threats;
  }

  private calculateTrackDistance(fromTileId: string, toTileId: string): number {
    const fromIndex = this.boardReader.getTrackIndex(fromTileId);
    const toIndex = this.boardReader.getTrackIndex(toTileId);
    
    if (fromIndex === null || toIndex === null) {
      return 0;
    }
    
    let distance = toIndex - fromIndex;
    if (distance < 0) {
      distance += 52;
    }
    
    return distance;
  }
}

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
    console.debug(`[SimpleBot] makeSmartMove player=${playerName} dice=${diceValue} color=${this.botColor}`);

    const captureCandidates = this.findCaptureOpportunities(diceValue);
    const captureFigureId = await this.tryFigureCandidates(playerName, diceValue, captureCandidates);
    if (captureFigureId !== null) {
      console.debug(`[SimpleBot] selected capture move piece=${captureFigureId}`);
      return { figureId: captureFigureId, diceValue };
    }

    const escapeCandidates = this.findVulnerableEscapes(diceValue);
    const escapeFigureId = await this.tryFigureCandidates(playerName, diceValue, escapeCandidates);
    if (escapeFigureId !== null) {
      console.debug(`[SimpleBot] selected vulnerable escape move piece=${escapeFigureId}`);
      return { figureId: escapeFigureId, diceValue };
    }

    const safeSpaceCandidates = this.findSafeSpaceMoves(diceValue);
    const safeSpaceFigureId = await this.tryFigureCandidates(playerName, diceValue, safeSpaceCandidates);
    if (safeSpaceFigureId !== null) {
      console.debug(`[SimpleBot] selected safe-space move piece=${safeSpaceFigureId}`);
      return { figureId: safeSpaceFigureId, diceValue };
    }

    if (diceValue === 6) {
      const baseExitCandidates = this.exitFromBase();
      const baseExitFigureId = await this.tryFigureCandidates(playerName, diceValue, baseExitCandidates);
      if (baseExitFigureId !== null) {
        console.debug(`[SimpleBot] selected base exit move piece=${baseExitFigureId}`);
        return { figureId: baseExitFigureId, diceValue };
      }
    }

    const blockageCandidates = this.createBlockage(diceValue);
    const blockageFigureId = await this.tryFigureCandidates(playerName, diceValue, blockageCandidates);
    if (blockageFigureId !== null) {
      console.debug(`[SimpleBot] selected blockage move piece=${blockageFigureId}`);
      return { figureId: blockageFigureId, diceValue };
    }

    const fallbackFigureId = await this.chooseRandomFigure(playerName, diceValue);
    if (fallbackFigureId !== null) {
      console.debug(`[SimpleBot] selected fallback move piece=${fallbackFigureId}`);
      return { figureId: fallbackFigureId, diceValue };
    }

    const exhaustiveFigureId = await this.tryAllMovableFigures(playerName, diceValue);
    if (exhaustiveFigureId !== null) {
      console.debug(`[SimpleBot] selected exhaustive fallback move piece=${exhaustiveFigureId}`);
      return { figureId: exhaustiveFigureId, diceValue };
    }

    console.debug(`[SimpleBot] no valid move found for player=${playerName} dice=${diceValue}`);
    return null;
  }

  private async tryMove(
    playerName: string,
    diceValue: number,
    figureId: number,
  ): Promise<boolean> {
    const result = await this.makeMove(playerName, diceValue, figureId);
    console.debug(`[SimpleBot] tryMove player=${playerName} piece=${figureId} dice=${diceValue} valid=${result.valid} reason=${result.reason}`);
    return result.valid;
  }

  // ==================== STRATEGY METHODS ====================

  private findCaptureOpportunities(diceValue: number): number[] {
    const candidates: number[] = [];
    const myFigures = this.getMyFigures();

    for (const figure of myFigures) {
      if (figure.currentTileId.includes('BASE') || figure.currentTileId.includes('FINISH')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      const tile = this.boardReader.getTile(destination);
      if (!tile) continue;

      if (this.isTileSafe(destination)) {
        continue;
      }

      const enemies = tile.currentFigures.filter(f => f.color !== this.botColor);
      if (enemies.length > 0) {
        candidates.push(figure.id);
      }
    }

    return candidates;
  }

  private findVulnerableEscapes(diceValue: number): number[] {
    const candidates: number[] = [];
    const myFigures = this.getMyFigures();

    for (const figure of myFigures) {
      if (figure.currentTileId.includes('BASE') || figure.currentTileId.includes('FINISH')) {
        continue;
      }

      if (!this.isFigureVulnerable(figure)) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      const tile = this.boardReader.getTile(destination);
      if (!tile) continue;

      if (this.isTileSafe(destination)) {
        candidates.push(figure.id);
        continue;
      }

      const enemiesBehind = this.getEnemiesBehind(figure);
      if (enemiesBehind.length > 0) {
        const newDistance = this.calculateTrackDistance(enemiesBehind[0].currentTileId, destination);
        const oldDistance = this.calculateTrackDistance(enemiesBehind[0].currentTileId, figure.currentTileId);
        if (newDistance > oldDistance) {
          candidates.push(figure.id);
        }
      }
    }

    return candidates;
  }

  private findSafeSpaceMoves(diceValue: number): number[] {
    const candidates: number[] = [];
    const myFigures = this.getMyFigures();

    for (const figure of myFigures) {
      if (figure.currentTileId.includes('BASE') || figure.currentTileId.includes('FINISH')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      if (this.isTileSafe(destination)) {
        candidates.push(figure.id);
      }
    }

    return candidates;
  }

  private exitFromBase(): number[] {
    return this.getMyFigures()
      .filter((figure) => figure.currentTileId.includes('BASE'))
      .map((figure) => figure.id);
  }

  private createBlockage(diceValue: number): number[] {
    const candidates: number[] = [];
    const myFigures = this.getMyFigures();

    for (const figure of myFigures) {
      if (figure.currentTileId.includes('BASE') || figure.currentTileId.includes('FINISH')) {
        continue;
      }

      const destination = this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor);
      if (!destination) continue;

      const tile = this.boardReader.getTile(destination);
      if (!tile) continue;

      const ownFiguresOnTile = tile.currentFigures.filter(f => f.color === this.botColor);
      if (ownFiguresOnTile.length === 1) {
        const enemiesBehind = this.getEnemiesBehind(figure);
        if (enemiesBehind.length > 0) {
          candidates.push(figure.id);
        }
      }
    }

    return candidates;
  }

  private async chooseRandomFigure(playerName: string, diceValue: number): Promise<number | null> {
    const candidateFigures = this.getMovableFigures(diceValue);

    if (candidateFigures.length === 0) {
      return null;
    }

    const shuffledFigures = this.shuffleFigures(candidateFigures);
    return this.tryFiguresInOrder(playerName, diceValue, shuffledFigures);
  }

  private async tryAllMovableFigures(playerName: string, diceValue: number): Promise<number | null> {
    const candidateFigures = this.getMovableFigures(diceValue);
    return this.tryFiguresInOrder(playerName, diceValue, candidateFigures);
  }

  private async tryFigureCandidates(
    playerName: string,
    diceValue: number,
    figureIds: number[],
  ): Promise<number | null> {
    for (const figureId of figureIds) {
      if (await this.tryMove(playerName, diceValue, figureId)) {
        return figureId;
      }
    }
    return null;
  }

  private async tryFiguresInOrder(
    playerName: string,
    diceValue: number,
    figures: Figure[],
  ): Promise<number | null> {
    for (const figure of figures) {
      if (await this.tryMove(playerName, diceValue, figure.id)) {
        return figure.id;
      }
    }
    return null;
  }

  private getMovableFigures(diceValue: number): Figure[] {
    return this.getMyFigures().filter((figure) => {
      if (figure.currentTileId.includes('FINISH')) {
        return false;
      }

      if (figure.currentTileId.includes('BASE') && diceValue !== 6) {
        return false;
      }

      return Boolean(this.boardReader.computeDestination(figure.currentTileId, diceValue, this.botColor));
    });
  }

  private shuffleFigures<T>(items: T[]): T[] {
    return items
      .map((item) => ({ item, sortKey: Math.random() }))
      .sort((a, b) => a.sortKey - b.sortKey)
      .map((entry) => entry.item);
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

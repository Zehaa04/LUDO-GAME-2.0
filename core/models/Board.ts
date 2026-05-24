import { Tile } from "./Tile";
import { Figure } from "./Figure";
import { PlayerColor, TileType, FigureState } from "./types";

export class Board {
    // Modular board tracking data registry
    private tiles: Map<string, Tile> = new Map();

    constructor() {
        this.initializePhysicalBoardLayout();
    }

    
    private initializePhysicalBoardLayout(): void {
        // Generate the 52 shared circular track tiles (TRACK_0 to TRACK_51)
        for (let i = 0; i < 52; i++) {
            const tileId = `TRACK_${i}`;

            // Specific indices as SAFE zones
            const isSafe = (i % 13 === 0 || i % 13 === 8); 
            const type = isSafe ? TileType.Safe : TileType.Track;
            this.tiles.set(tileId, new Tile(tileId, type));
        }

        // Generate Home,Column and finish tiles for each player
        const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
        
        colors.forEach(color => {
            // Each player has 4 individual home slots for their figures
            for (let i = 0; i < 4; i++) {
                const baseId = `${color}_BASE_${i}`;
                this.tiles.set(baseId, new Tile(baseId, TileType.Home, color));
            }

            // Columns with 5 tiles
            for (let step = 0; step < 5; step++) {
                const columnId = `${color}_COLUMN_${step}`;
                this.tiles.set(columnId, new Tile(columnId, TileType.Column, color));
            }

            // Finish tile)
            const finishId = `${color}_FINISH`;
            this.tiles.set(finishId, new Tile(finishId, TileType.Finish, color));
        });
    }

    
    public getTile(tileId: string): Tile | undefined {
        return this.tiles.get(tileId);
    }

    public placeFigure(figure: Figure, tileId: string): void {
        const targetTile = this.getTile(tileId);
        if (!targetTile) {
            throw new Error(`Board Configuration Error: Tile ID ${tileId} does not exist.`);
        }
        targetTile.currentFigures.push(figure);
        
        // Dynamically keep figure states synced with our tile types for easy rules evaluation
        if (targetTile.type === TileType.Home) figure.state = FigureState.Home;
        else if (targetTile.type === TileType.Finish) figure.state = FigureState.Finish;
        else figure.state = FigureState.Tile;
    }

    public removeFigureFromTile(figureId: number, color: PlayerColor, tileId: string): void {
        const targetTile = this.getTile(tileId);
        if (targetTile) {
            targetTile.currentFigures = targetTile.currentFigures.filter(
                f => !(f.id === figureId && f.color === color)
            );
        }
    }

    public moveFigure(figure: Figure, fromTileId: string, toTileId: string): void {
        this.removeFigureFromTile(figure.id, figure.color, fromTileId);
        this.placeFigure(figure, toTileId);
    }

    public getAllActiveFigures(): Figure[] {
        const allFigures: Figure[] = [];
        this.tiles.forEach(tile => {
            allFigures.push(...tile.currentFigures);
        });
        return allFigures;
    }

    public resetBoardState(): void {
        this.tiles.forEach(tile => {
            tile.currentFigures = [];
        });
    }
}
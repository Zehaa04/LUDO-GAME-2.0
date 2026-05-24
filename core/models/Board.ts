import { Tile } from "./Tile";
import { Figure } from "./Figure";
import { PlayerColor, TileType, FigureState } from "./types";

export class Board {
    // Standard modular board tracking data registry
    private tiles: Map<string, Tile> = new Map();

    constructor() {
        this.initializePhysicalBoardLayout();
    }

    /**
     * Initializes the static map definitions for our 52-tile loop, 
     * bases, and private home columns according to the game geometry.
     */
    private initializePhysicalBoardLayout(): void {
        // 1. Generate the 52 shared circular track tiles (TRACK_0 to TRACK_51)
        for (let i = 0; i < 52; i++) {
            const tileId = `TRACK_${i}`;
            // Let's designate specific indices as SAFE zones (e.g., Star spaces)
            const isSafe = (i % 13 === 0 || i % 13 === 8); 
            const type = isSafe ? TileType.Safe : TileType.Track;
            this.tiles.set(tileId, new Tile(tileId, type));
        }

        // 2. Generate specialized Base areas (Home) and private paths for each player
        const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
        
        colors.forEach(color => {
            // Each player has 4 individual base slots for their figures
            for (let i = 0; i < 4; i++) {
                const baseId = `${color}_BASE_${i}`;
                this.tiles.set(baseId, new Tile(baseId, TileType.Home, color));
            }

            // Private target avenues (Home Columns containing 5 tiles)
            for (let step = 0; step < 5; step++) {
                const columnId = `${color}_COLUMN_${step}`;
                this.tiles.set(columnId, new Tile(columnId, TileType.Column, color));
            }

            // The absolute winning terminal endpoint (Destination Box)
            const finishId = `${color}_FINISH`;
            this.tiles.set(finishId, new Tile(finishId, TileType.Finish, color));
        });
    }

    /**
     * Retrieves a concrete tile object from our registry map via its ID string.
     */
    public getTile(tileId: string): Tile | undefined {
        return this.tiles.get(tileId);
    }

    /**
     * Places a specific game figure onto a designated destination tile.
     */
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

    /**
     * Clears a physical piece entirely off a specific tile during movements.
     */
    public removeFigureFromTile(figureId: number, color: PlayerColor, tileId: string): void {
        const targetTile = this.getTile(tileId);
        if (targetTile) {
            targetTile.currentFigures = targetTile.currentFigures.filter(
                f => !(f.id === figureId && f.color === color)
            );
        }
    }

    /**
     * Moves a figure from one tile to another, handling the removal and placement
     * in a single operation to ensure consistency.
     */
    public moveFigure(figure: Figure, fromTileId: string, toTileId: string): void {
        this.removeFigureFromTile(figure.id, figure.color, fromTileId);
        this.placeFigure(figure, toTileId);
    }

    /**
     * Scans the complete map array layout to return every single figure currently active.
     * This makes it easy for your AI bot to parse positions on its turn!
     */
    public getAllActiveFigures(): Figure[] {
        const allFigures: Figure[] = [];
        this.tiles.forEach(tile => {
            allFigures.push(...tile.currentFigures);
        });
        return allFigures;
    }

    /**
     * Clears the current positions of all components to start fresh.
     */
    public resetBoardState(): void {
        this.tiles.forEach(tile => {
            tile.currentFigures = [];
        });
    }
}
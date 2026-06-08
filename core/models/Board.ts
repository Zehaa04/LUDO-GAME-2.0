import { Tile } from "./Tile";
import { Figure } from "./Figure";
import { PlayerColor, TileType, FigureState } from "./types";
import { IBoardReader } from "../ports/IBoardReader";

export class Board implements IBoardReader{
    // Modular board tracking data registry
    private tiles: Map<string, Tile> = new Map();
    //---------------------
    private trackPath: string[] = [];
    private homePaths: Map<PlayerColor, string[]> = new Map();
    private entryPoints: Map<PlayerColor, number> = new Map();
    private branchPoints: Map<PlayerColor, number> = new Map();
    //--------------------- Added by Smit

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
            this.trackPath.push(tileId); // Added by Smit
        }

        //-----------------
        this.entryPoints.set(PlayerColor.Blue,   0);
        this.entryPoints.set(PlayerColor.Red,   13);
        this.entryPoints.set(PlayerColor.Green, 26);
        this.entryPoints.set(PlayerColor.Yellow,39);

        this.branchPoints.set(PlayerColor.Blue,  50);
        this.branchPoints.set(PlayerColor.Red,   24);
        this.branchPoints.set(PlayerColor.Green, 37); 
        this.branchPoints.set(PlayerColor.Yellow,11);
        //----------------- Added by Smit

        // Generate Home,Column and finish tiles for each player
        const colors = [PlayerColor.Red, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Yellow];
        
        colors.forEach(color => {
            // Each player has 4 individual home slots for their figures
            for (let i = 0; i < 4; i++) {
                const baseId = `${color}_BASE_${i}`;
                this.tiles.set(baseId, new Tile(baseId, TileType.Home, color));
            }

            // Columns with 5 tiles
            const homePath: string[] = []; // Added by Smit
            for (let step = 0; step < 5; step++) {
                const columnId = `${color}_COLUMN_${step}`;
                this.tiles.set(columnId, new Tile(columnId, TileType.Column, color));
                homePath.push(columnId); //Added by Smit
            }

            // Finish tile)
            const finishId = `${color}_FINISH`;
            this.tiles.set(finishId, new Tile(finishId, TileType.Finish, color));
            homePath.push(finishId); //Added by Smit

            this.homePaths.set(color, homePath); //Added by Smit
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
        figure._setPosition(tileId); // Added by Smit
        
        // Dynamically keep figure states synced with our tile types for easy rules evaluation
        if (targetTile.type === TileType.Home) figure.state = FigureState.Home;
        else if (targetTile.type === TileType.Finish) figure.state = FigureState.Finish;
        else figure.state = FigureState.Tile;
    }

    public removeFigureFromTile(figureId: number, tileId: string): void {
        const targetTile = this.getTile(tileId);
        if (!targetTile) throw new Error(`Board Configuration Error: Tile ID ${tileId} does not exist.`);
        targetTile.currentFigures = targetTile.currentFigures.filter(
            f => f.id === figureId
        );
    } // Edited by Smit - removed color parameter since now we can directly fetch the specific Figure using Figure.currentTileId

    public moveFigure(figure: Figure, fromTileId: string, toTileId: string): void {
        this.removeFigureFromTile(figure.id, fromTileId); //Edited by Smit - removed color Parameter since now we can directly fetch the specific Figure using Figure.currentTileId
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

    //------------
    public computeDestination(
    fromTileId: string,
    steps:      number,
    color:      PlayerColor
    ): string | null {

    const branchIndex = this.branchPoints.get(color)!;
    const homePath    = this.homePaths.get(color)!;

    // --- Case A: piece is already in the home column ---
    if (fromTileId.startsWith(`${color}_COLUMN`) || fromTileId === `${color}_FINISH`) {
        const currentHomeIndex = homePath.indexOf(fromTileId);
        const targetHomeIndex  = currentHomeIndex + steps;

        if (targetHomeIndex >= homePath.length) return null; // overshoots
        return homePath[targetHomeIndex];
    }

    // --- Case B: piece is on the main track ---
    const currentTrackIndex = this.trackPath.indexOf(fromTileId);
    let   remaining         = steps;
    let   cursor            = currentTrackIndex;

    while (remaining > 0) {
        // Check if the NEXT step crosses the branch point
        const nextTrackIndex = (cursor + 1) % 52;

        if (cursor === branchIndex) {
            // Piece leaves the track — hand off remaining steps to home path
            const targetHomeIndex = remaining - 1; // one step consumed entering COLUMN_0

            if (targetHomeIndex >= homePath.length) return null; // overshoots
            return homePath[targetHomeIndex];
        }

        cursor = nextTrackIndex;
        remaining--;
    }

    return this.trackPath[cursor];
    }

    public stepsToFinish(fromTileId: string, color: PlayerColor): number {
    const homePath    = this.homePaths.get(color)!;
    const branchIndex = this.branchPoints.get(color)!;
    const finishId    = `${color}_FINISH`;

    // Already in home column
    if (fromTileId.startsWith(`${color}_COLUMN`) || fromTileId === finishId) {
        const currentHomeIndex = homePath.indexOf(fromTileId);
        return homePath.length - 1 - currentHomeIndex; // steps left to FINISH
    }

    // On main track — count steps to branch point, then remaining home steps
    const currentTrackIndex  = this.trackPath.indexOf(fromTileId);
    let   stepsTobranchPoint = 0;
    let   cursor             = currentTrackIndex;

    while (cursor !== branchIndex) {
        cursor = (cursor + 1) % 52;
        stepsTobranchPoint++;
    }

    // +1 to enter COLUMN_0, then 5 more to reach FINISH (index 5 in homePath)
    const stepsInsideHome = homePath.length; // COLUMN_0 through FINISH = 6 steps
    return stepsTobranchPoint + stepsInsideHome;
}
    public getEntryTileId(color: PlayerColor): string {
        const index = this.entryPoints.get(color)!;
        return this.trackPath[index];
    }
    // New method — RuleEngine needs this to check occupants on a tile
    public getOccupants(tileId: string): Figure[] {
        return this.getTile(tileId)?.currentFigures ?? [];
    }
    //-----------Added by Smit
}
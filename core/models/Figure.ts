import { FigureState, PlayerColor } from "./types";

export class Figure {
    id: number;
    color: PlayerColor;
    state: FigureState;
    currentTileId: string;
    isShielded = false;

    constructor(id: number, color: PlayerColor, startingTileId: string) {
        this.id = id;
        this.color = color;
        this.state = FigureState.Home;
        this.currentTileId = startingTileId;
    }

    getState(): FigureState {
        if (this.currentTileId.includes("BASE")) {
            this.state = FigureState.Home;
        } else if (this.currentTileId.includes("FINISH")) {
            this.state = FigureState.Finish;
        } else {
            this.state = FigureState.Tile;
        }

        return this.state;
    }

    _setPosition(tileId: string): void {
        this.currentTileId = tileId;
    }

    getCurrentTileId(): string {
        return this.currentTileId;
    }
}

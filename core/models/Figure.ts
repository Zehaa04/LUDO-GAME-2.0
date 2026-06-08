import { PlayerColor, FigureState } from "./types";

export class Figure {
    id: number;
    color: PlayerColor;
    state: FigureState;
    currentTileId: string;
    isShielded: boolean = false; //Added by Smit

    constructor(id: number, color: PlayerColor, startingTileId: string) {
        this.id = id;
        this.color = color;
        this.state = FigureState.Home;
        this.currentTileId = startingTileId; //Added by Smit
    }

    //-----------
    getState(): FigureState {
        if (this.currentTileId.includes("BASE"))   {this.state = FigureState.Home; return this.state; }
        else if (this.currentTileId.includes("FINISH")) {this.state = FigureState.Finish; return this.state;}
        else {this.state = FigureState.Tile; return this.state;}
    }
    _setPosition(tileId: string): void {
    this.currentTileId = tileId;
    }
    getCurrentTileId(): string{
        return this.currentTileId;
    }
    //-----------Added by Smit
}
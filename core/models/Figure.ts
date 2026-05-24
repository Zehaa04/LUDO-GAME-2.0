import { PlayerColor, FigureState } from "./types";

export class Figure {
    id: number;
    color: PlayerColor;
    state: FigureState;

    constructor(id: number, color: PlayerColor) {
        this.id = id;
        this.color = color;
        this.state = FigureState.Home;
    }
}
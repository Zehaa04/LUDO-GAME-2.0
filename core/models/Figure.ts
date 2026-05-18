import { PlayerColor } from "./player";

export enum FigureState {
    Home = 'home',
    Field = 'field',
    Finish = 'finish',
}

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
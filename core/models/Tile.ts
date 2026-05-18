import { Figure } from "./Figure";
import { PlayerColor } from "./player";

export enum TileType {
    Home = 'home',
    Track = 'track',
    Safe = 'safe',
    Column = 'column',
    Finish = 'finish',
}


export class Tile {
    id : string;
    type: TileType;
    owner?: PlayerColor;
    currentFigures: Figure[];

    constructor(id: string, type: TileType, owner?: PlayerColor) {
        this.id = id;
        this.type = type;
        this.owner = owner;
        this.currentFigures = [];
    }
}
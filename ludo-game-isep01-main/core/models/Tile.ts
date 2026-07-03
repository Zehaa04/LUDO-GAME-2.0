import { Figure } from "./Figure";
import { PlayerColor, TileType } from "./types";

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
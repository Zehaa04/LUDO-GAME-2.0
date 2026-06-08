import { Figure } from "./Figure";
import { PlayerColor } from "./types";

export class Player {
    isAI: boolean;
    name: string;
    color: PlayerColor;
    figures: Figure[];

    constructor (isAI: boolean, name: string, color: PlayerColor) {
        this.isAI = isAI;
        this.name = name;
        this.color = color;
        
        this.figures = [new Figure(0, color, `${color}_BASE_0`), new Figure(1, color, `${color}_BASE_1`), new Figure(2, color, `${color}_BASE_2`), new Figure(3, color, `${color}_BASE_3`)]; //Edited by Smit - Added startingTileId parameter to Figure constructor to directly set the initial position of each figure based on the player's color

    }
}    
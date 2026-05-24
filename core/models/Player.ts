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
        
        this.figures = [new Figure(0, color), new Figure(1, color), new Figure(2, color), new Figure(3, color)];
    }
}
    
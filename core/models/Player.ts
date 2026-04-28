import { Figure } from "./Figure";


class Player {
    isAI: boolean;
    name: string;
    color: string;
    
    figures: Figure[];

    constructor (isAI: boolean, name: string, color: string) {
        this.isAI = isAI;
        this.name = name;
        this.color = color;
        
        this.figures = [new Figure(0, color), new Figure(1, color), new Figure(2, color), new Figure(3, color)];
    }
}
    
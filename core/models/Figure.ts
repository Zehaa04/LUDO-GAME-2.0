export class Figure {
    id: number;
    color: string;
    position: number;
    state: 'home' | 'field' | 'finish';

    constructor(id: number, color: string) {
        this.id = id;
        this.color = color;
        this.position = 0;
        this.state = 'home';
    }
}

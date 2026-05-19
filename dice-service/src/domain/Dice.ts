export class Dice {
    public static roll(): number {
        return Math.floor(Math.random() * 6) + 1;
    }
}
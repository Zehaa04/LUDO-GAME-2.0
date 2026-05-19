import { RollDiceUseCase } from './ports/in/RollDiceUseCase';
import { Dice } from '../domain/Dice';

export class DiceApplicationService implements RollDiceUseCase {
    public execute(): number {
        return Dice.roll();
    }
}
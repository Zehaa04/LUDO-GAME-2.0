import { IDiceService } from "../ports/IDiceService";
import { Dice } from "../../dice-service/src/domain/Dice";

export class DiceAdapter implements IDiceService {
  async roll(): Promise<number> {
    // The original Dice.roll() is synchronous, but our port expects async
    return Promise.resolve(Dice.roll());
  }
}

import { Dice } from "../domain/Dice";
import { DiceApplicationService } from "./DiceApplicationService";

describe("DiceApplicationService", () => {
  it("delegates execution to Dice.roll", () => {
    const rollSpy = jest.spyOn(Dice, "roll").mockReturnValue(4);

    const service = new DiceApplicationService();
    const result = service.execute();

    expect(rollSpy).toHaveBeenCalledTimes(1);
    expect(result).toBe(4);

    rollSpy.mockRestore();
  });
});

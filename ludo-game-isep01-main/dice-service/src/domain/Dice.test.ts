import { Dice } from "./Dice";

describe("Dice", () => {
  it("returns an integer between 1 and 6", () => {
    for (let index = 0; index < 100; index += 1) {
      const result = Dice.roll();

      expect(Number.isInteger(result)).toBe(true);
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(6);
    }
  });
});

import { generateLobbyCode } from "../src/core/utils/generateLobbyCode";

describe("HARD-024 generateLobbyCode", () => {
  it("generates five-character uppercase alphanumeric codes", () => {
    for (let i = 0; i < 100; i += 1) {
      expect(generateLobbyCode()).toMatch(/^[0-9A-Z]{5}$/);
    }
  });

  it("uses random values when selecting code characters", () => {
    const randomSpy = jest.spyOn(Math, "random")
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1 / 36)
      .mockReturnValueOnce(10 / 36)
      .mockReturnValueOnce(35 / 36)
      .mockReturnValueOnce(0.999999);

    expect(generateLobbyCode()).toBe("01AZZ");
    expect(randomSpy).toHaveBeenCalledTimes(5);
    randomSpy.mockRestore();
  });
});

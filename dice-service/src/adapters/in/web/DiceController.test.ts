import { Request, Response } from "express";
import { RollDiceUseCase } from "../../../application/ports/in/RollDiceUseCase";
import { DiceController } from "./DiceController";

const createResponseMock = () => {
  const response = {
    status: jest.fn(),
    json: jest.fn(),
  } as unknown as Response;

  (response.status as unknown as jest.Mock).mockReturnValue(response);
  return response;
};

describe("DiceController", () => {
  it("returns 200 with the rolled value", () => {
    const useCase: RollDiceUseCase = {
      execute: jest.fn().mockReturnValue(5),
    };
    const controller = new DiceController(useCase);
    const response = createResponseMock();

    controller.handleRoll({} as Request, response);

    expect(useCase.execute).toHaveBeenCalledTimes(1);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({ value: 5 });
  });

  it("returns 500 when the use case throws", () => {
    const useCase: RollDiceUseCase = {
      execute: jest.fn(() => {
        throw new Error("dice failure");
      }),
    };
    const controller = new DiceController(useCase);
    const response = createResponseMock();

    controller.handleRoll({} as Request, response);

    expect(useCase.execute).toHaveBeenCalledTimes(1);
    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      error: "Failed to process dice roll operation.",
    });
  });
});

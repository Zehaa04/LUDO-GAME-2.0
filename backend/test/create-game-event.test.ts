import { createGameEvent } from "@core/domain/createGameEvent";
import { GameEventType } from "@core/domain/GameEventType";

describe("createGameEvent", () => {
  it("preserves gameId, type, payload, and creates a Date timestamp", () => {
    const payload = {
      level: 3,
      createdBy: "system",
      nested: {
        room: "alpha",
      },
    };
    const before = Date.now();

    const event = createGameEvent("game-123", GameEventType.GAME_STARTED, payload);

    const after = Date.now();

    expect(event.gameId).toBe("game-123");
    expect(event.type).toBe(GameEventType.GAME_STARTED);
    expect(event.payload).toBe(payload);
    expect(event.timestamp).toBeInstanceOf(Date);
    expect(event.timestamp.getTime()).toBeGreaterThanOrEqual(before);
    expect(event.timestamp.getTime()).toBeLessThanOrEqual(after);
  });

  it("preserves primitive payload values exactly", () => {
    const event = createGameEvent("game-456", GameEventType.TURN_CHANGED, "RED");

    expect(event.payload).toBe("RED");
  });
});

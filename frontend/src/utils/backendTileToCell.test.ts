import { describe, expect, it } from "vitest";
import { backendTileToCell } from "./backendTileToCell";

describe("FE-046 backend tile-to-board mapping", () => {
  it.each([
    ["Red_BASE_0", "1-1"], ["Red_START", "1-6"], ["Red_COLUMN_0", "1-7"],
    ["Blue_BASE_3", "4-13"], ["Blue_START", "6-13"], ["Blue_COLUMN_0", "7-13"],
    ["Green_BASE_2", "13-1"], ["Green_START", "8-1"], ["Green_COLUMN_0", "7-1"],
    ["Yellow_BASE_1", "10-13"], ["Yellow_START", "13-8"], ["Yellow_COLUMN_0", "13-7"],
  ])("maps %s to its color-owned board cell", (tileId, expected) => {
    expect(backendTileToCell(tileId)).toBe(expected);
  });

  it("handles core track boundaries, wrapped indexes, finish, coordinates, and malformed values safely", () => {
    expect(backendTileToCell("TRACK_0")).toBe("6-13");
    expect(backendTileToCell("TRACK_51")).toBe("6-14");
    // A negative track id is malformed input; the mapper still returns a safe board cell.
    expect(backendTileToCell("TRACK_-1")).toBe("6-12");
    expect(backendTileToCell("TRACK_52")).toBe("6-13");
    expect(backendTileToCell("12-4")).toBe("12-4");
    expect(backendTileToCell("Green_FINISH")).toBe("7-7");
    expect(backendTileToCell("not-a-tile")).toBe("7-7");
    expect(backendTileToCell()).toBe("7-7");
  });
});

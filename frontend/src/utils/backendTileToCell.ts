type Color = "red" | "green" | "yellow" | "blue";

const mainRoute: string[] = [
  "1-6",
  "2-6",
  "3-6",
  "4-6",
  "5-6",
  "6-5",
  "6-4",
  "6-3",
  "6-2",
  "6-1",
  "6-0",
  "7-0",
  "8-0",
  "8-1",
  "8-2",
  "8-3",
  "8-4",
  "8-5",
  "9-6",
  "10-6",
  "11-6",
  "12-6",
  "13-6",
  "14-6",
  "14-7",
  "14-8",
  "13-8",
  "12-8",
  "11-8",
  "10-8",
  "9-8",
  "8-9",
  "8-10",
  "8-11",
  "8-12",
  "8-13",
  "8-14",
  "7-14",
  "6-14",
  "6-13",
  "6-12",
  "6-11",
  "6-10",
  "6-9",
  "5-8",
  "4-8",
  "3-8",
  "2-8",
  "1-8",
  "0-8",
  "0-7",
  "0-6",
];

const baseCells: Record<Color, string[]> = {
  red: ["1-1", "1-4", "4-1", "4-4"],
  blue: ["1-10", "1-13", "4-10", "4-13"],
  green: ["10-1", "10-4", "13-1", "13-4"],
  yellow: ["10-10", "10-13", "13-10", "13-13"],
};

const columnCells: Record<Color, string[]> = {
  red: ["1-7", "2-7", "3-7", "4-7", "5-7"],
  blue: ["7-13", "7-12", "7-11", "7-10", "7-9"],
  green: ["7-1", "7-2", "7-3", "7-4", "7-5"],
  yellow: ["13-7", "12-7", "11-7", "10-7", "9-7"],
};

function normalizeColor(value: string): Color | null {
  const lowerValue = value.toLowerCase();

  if (
    lowerValue === "red" ||
    lowerValue === "green" ||
    lowerValue === "yellow" ||
    lowerValue === "blue"
  ) {
    return lowerValue;
  }

  return null;
}

export function backendTileToCell(tileId: string): string {
  if (tileId.startsWith("TRACK_")) {
    const backendIndex = Number(tileId.replace("TRACK_", ""));

    if (!Number.isInteger(backendIndex)) {
      return "7-7";
    }

    const frontendIndex = (backendIndex + 39) % 52;
    return mainRoute[frontendIndex] ?? "7-7";
  }

  if (tileId.includes("_BASE_")) {
    const [rawColor, , rawIndex] = tileId.split("_");
    const color = normalizeColor(rawColor);
    const index = Number(rawIndex);

    if (!color || !Number.isInteger(index)) {
      return "7-7";
    }

    return baseCells[color][index] ?? baseCells[color][0];
  }

  if (tileId.includes("_COLUMN_")) {
    const [rawColor, , rawIndex] = tileId.split("_");
    const color = normalizeColor(rawColor);
    const index = Number(rawIndex);

    if (!color || !Number.isInteger(index)) {
      return "7-7";
    }

    return columnCells[color][index] ?? columnCells[color][0];
  }

  if (tileId.includes("_FINISH")) {
    return "7-7";
  }

  return "7-7";
}
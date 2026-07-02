type Color = "red" | "green" | "yellow" | "blue";

const homeCells: Record<Color, string[]> = {
  red: ["1-1", "1-4", "4-1", "4-4"],
  blue: ["1-10", "1-13", "4-10", "4-13"],
  green: ["10-1", "10-4", "13-1", "13-4"],
  yellow: ["10-10", "10-13", "13-10", "13-13"],
};

const startCells: Record<Color, string> = {
  red: "1-6",
  blue: "6-13",
  green: "8-1",
  yellow: "13-8",
};

const visualRoute: string[] = [
  "1-6", "2-6", "3-6", "4-6", "5-6", "6-5", "6-4", "6-3", "6-2",
  "6-1", "6-0", "7-0", "8-0", "8-1", "8-2", "8-3", "8-4", "8-5",
  "9-6", "10-6", "11-6", "12-6", "13-6", "14-6", "14-7", "14-8",
  "13-8", "12-8", "11-8", "10-8", "9-8", "8-9", "8-10", "8-11", "8-12",
  "8-13", "8-14", "7-14", "6-14", "6-13", "6-12", "6-11", "6-10", "6-9",
  "5-8", "4-8", "3-8", "2-8", "1-8", "0-8", "0-7", "0-6",
];

const CORE_TRACK_ZERO_VISUAL_INDEX = 39;

const coreTrackToCell: string[] = Array.from({ length: 52 }, (_, coreIndex) => {
  const visualIndex = (CORE_TRACK_ZERO_VISUAL_INDEX + coreIndex) % 52;
  return visualRoute[visualIndex];
});

const homePathCells: Record<Color, string[]> = {
  red: ["1-7", "2-7", "3-7", "4-7", "5-7", "6-7", "7-7"],
  blue: ["7-13", "7-12", "7-11", "7-10", "7-9", "7-8", "7-7"],
  green: ["7-1", "7-2", "7-3", "7-4", "7-5", "7-6", "7-7"],
  yellow: ["13-7", "12-7", "11-7", "10-7", "9-7", "8-7", "7-7"],
};

function getColorFromTile(tileId: string): Color | null {
  const value = tileId.toLowerCase();

  if (value.includes("red") || value.includes("rot")) return "red";
  if (value.includes("blue") || value.includes("blau")) return "blue";
  if (value.includes("green") || value.includes("gruen") || value.includes("grün")) return "green";
  if (value.includes("yellow") || value.includes("gelb")) return "yellow";

  if (/^r[_-]?\d+/i.test(tileId)) return "red";
  if (/^b[_-]?\d+/i.test(tileId)) return "blue";
  if (/^g[_-]?\d+/i.test(tileId)) return "green";
  if (/^y[_-]?\d+/i.test(tileId)) return "yellow";

  return null;
}

function getLastNumber(tileId: string) {
  const matches = tileId.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  return Number(matches[matches.length - 1]);
}

function normalizeTrackIndex(index: number) {
  return ((index % 52) + 52) % 52;
}

function isBaseTile(normalized: string) {
  return (
    normalized.includes("BASE") ||
    normalized.includes("YARD") ||
    normalized.includes("HOME_BASE") ||
    normalized.includes("START_AREA")
  );
}

function isFinishTile(normalized: string) {
  return (
    normalized.includes("FINISH") ||
    normalized.includes("FINISHED") ||
    normalized.includes("GOAL") ||
    normalized.includes("DESTINATION") ||
    normalized.endsWith("_END")
  );
}

function isHomeColumnTile(normalized: string) {
  return (
    normalized.includes("HOME_COLUMN") ||
    normalized.includes("HOME_PATH") ||
    normalized.includes("FINAL_PATH") ||
    normalized.includes("SAFE_HOME") ||
    normalized.includes("COLUMN")
  );
}

export function backendTileToCell(tileId?: string | null) {
  if (!tileId) return "7-7";

  const cleanTileId = String(tileId).trim();
  const normalized = cleanTileId.toUpperCase();

  if (/^\d{1,2}-\d{1,2}$/.test(cleanTileId)) {
    return cleanTileId;
  }

  const rowColMatch = cleanTileId.match(/(\d{1,2})[_-](\d{1,2})$/);
  if (rowColMatch && !normalized.includes("TRACK")) {
    const row = Number(rowColMatch[1]);
    const col = Number(rowColMatch[2]);

    if (row >= 0 && row <= 14 && col >= 0 && col <= 14) {
      return `${row}-${col}`;
    }
  }

  const color = getColorFromTile(cleanTileId);
  const number = getLastNumber(cleanTileId);

  if (isBaseTile(normalized)) {
    if (color) {
      const index = number === null ? 0 : Math.max(0, Math.min(3, number));
      return homeCells[color][index];
    }
    return "7-7";
  }

  if (isFinishTile(normalized)) {
    return "7-7";
  }

  if (normalized.includes("START") && color) {
    return startCells[color];
  }

  if (isHomeColumnTile(normalized) && color && number !== null) {
    const index = Math.max(0, Math.min(homePathCells[color].length - 1, number));
    return homePathCells[color][index];
  }

  if (normalized.includes("TRACK") && number !== null) {
    const index = normalizeTrackIndex(number);
    return coreTrackToCell[index];
  }

  if (number !== null) {
    const index = normalizeTrackIndex(number);
    return coreTrackToCell[index];
  }

  return "7-7";
}

export default backendTileToCell;

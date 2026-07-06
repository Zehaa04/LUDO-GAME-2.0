import { PlayerColor } from "../models/types";

/**
 * Extract the numeric portion from a tile ID.
 * 
 * Examples:
 * - "TRACK_13" → 13
 * - "RED_BASE_0" → 0
 * - "BLUE_COLUMN_3" → 3
 * - "GREEN_FINISH" → 0 (no numeric part)
 */
export function extractTileNumber(tileId: string): number {
  const parts = tileId.split("_");
  const lastPart = parts[parts.length - 1];
  const num = parseInt(lastPart, 10);
  return isNaN(num) ? 0 : num;
}

/**
 * Get the label/type of a tile from its ID.
 * Returns appropriate label for all tile types including safe spaces.
 * 
 * Examples:
 * - "TRACK_13" → "BOARD"
 * - "TRACK_0" → "SAFE SPACE"
 * - "TRACK_8" → "SAFE SPACE"
 * - "RED_BASE_0" → "BASE"
 * - "BLUE_COLUMN_3" → "COLUMN"
 * - "GREEN_FINISH" → "FINISH"
 */
export function getTileLabel(tileId: string): string {
  // Handle BASE tiles: RED_BASE_0 → "BASE"
  if (tileId.includes("_BASE_")) {
    return "BASE";
  }
  
  // Handle COLUMN tiles: RED_COLUMN_3 → "COLUMN"
  if (tileId.includes("_COLUMN_")) {
    return "COLUMN";
  }
  
  // Handle FINISH tiles: RED_FINISH → "FINISH"
  if (tileId.endsWith("_FINISH")) {
    return "FINISH";
  }
  
  // Handle TRACK tiles: detect safe spaces
  // Safe spaces are at indices where (i % 13 === 0 || i % 13 === 8)
  // This includes entry points (0, 13, 26, 39) and star tiles (8, 21, 34)
  if (tileId.startsWith("TRACK_")) {
    const number = extractTileNumber(tileId);
    const isSafe = number % 13 === 0 || number % 13 === 8;
    return isSafe ? "SAFE SPACE" : "BOARD";
  }
  
  // Fallback: return full ID
  return tileId;
}

/**
 * Format a tile ID for display in user-facing messages.
 * 
 * Examples:
 * - "TRACK_13" → "13"
 * - "RED_BASE_0" → "0(BASE)"
 * - "BLUE_COLUMN_3" → "3(COLUMN)"
 * - "GREEN_FINISH" → "0(FINISH)"
 */
export function formatTileDisplay(
  tileId: string, 
  options?: {
    fromTileId?: string;
    playerColor?: PlayerColor;
  }
): string {
  const number = extractTileNumber(tileId);
  const label = getTileLabel(tileId);
  
  // Special tiles show as "0(BASE)", "3(COLUMN)", etc.
  if (label !== "") {
    return `${number}(${label})`;
  }
  
  // Regular track tiles show as just the number: "13"
  return `${number}`;
}

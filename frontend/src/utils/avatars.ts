import type { Color } from "../types/gameSnapshot";
import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

/**
 * Default avatars mapped to colors.
 * Used as fallback when backend doesn't provide avatar info.
 */
const AVATARS_BY_COLOR: Record<Color, string> = {
  red: foxAvatar,
  blue: owlAvatar,
  green: turtleAvatar,
  yellow: rabbitAvatar,
};

/**
 * Get avatar for a player.
 * Priority:
 * 1. Custom avatar from backend
 * 2. Color-based default avatar
 * 3. Generic fallback
 */
export function getPlayerAvatar(
  playerColor: Color,
  customAvatar?: string | null
): string {
  if (customAvatar) {
    return customAvatar;
  }
  return AVATARS_BY_COLOR[playerColor] || foxAvatar;
}

/**
 * Generate a simple emoji avatar from player name.
 * Useful for quick visual identification.
 */
export function getPlayerInitialAvatar(playerName: string): string {
  if (!playerName) return "👤";
  
  const firstChar = playerName[0].toUpperCase();
  
  // Map initials to emojis for common names
  const emojiMap: Record<string, string> = {
    A: "🦁",
    B: "🐻",
    C: "🐱",
    D: "🦆",
    E: "🦅",
    F: "🦊",
    G: "🦒",
    H: "🐴",
    I: "🦅",
    J: "🦘",
    K: "🐱",
    L: "🦁",
    M: "🐵",
    N: "🐢",
    O: "🦉",
    P: "🐧",
    Q: "👑",
    R: "🐰",
    S: "🦑",
    T: "🐯",
    U: "🦦",
    V: "🦅",
    W: "🐺",
    X: "❌",
    Y: "🦅",
    Z: "⚡",
  };
  
  return emojiMap[firstChar] || "👤";
}

/**
 * Generate a color-safe background color for player badges.
 * Ensures good contrast with text.
 */
export function getPlayerBgColor(playerColor: Color): string {
  const bgMap: Record<Color, string> = {
    red: "#ff6b6b",
    blue: "#4ecdc4",
    green: "#95e1d3",
    yellow: "#ffe66d",
  };
  return bgMap[playerColor] || "#ccc";
}

/**
 * Generate text color that contrasts with background.
 */
export function getPlayerTextColor(playerColor: Color): string {
  const textMap: Record<Color, string> = {
    red: "#fff",
    blue: "#fff",
    green: "#000",
    yellow: "#000",
  };
  return textMap[playerColor] || "#000";
}

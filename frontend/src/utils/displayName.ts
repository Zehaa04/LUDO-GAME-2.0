type Color = "red" | "green" | "yellow" | "blue";

const DEFAULT_PLAYER_NAMES_BY_COLOR: Record<Color, string> = {
  red: "Fox",
  blue: "Owl",
  green: "Turtle",
  yellow: "Rabbit",
};

export function getDisplayNameForColor(originalName: string | undefined, color: Color) {
  const currentUser = localStorage.getItem("ludo-user") || "";
  if (currentUser === "Guest" && color === "red") return "Guest";

  return String(originalName ?? DEFAULT_PLAYER_NAMES_BY_COLOR[color]);
}

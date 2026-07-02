type Color = "red" | "green" | "yellow" | "blue";

type TurnIndicatorProps = {
  currentPlayerName: string;
  currentPlayerColor: Color;
  isYourTurn?: boolean;
};

import { getDisplayNameForColor } from "../utils/displayName";

const COLOR_LABEL: Record<Color, string> = {
  red: "Red",
  green: "Green",
  yellow: "Yellow",
  blue: "Blue",
};

function TurnIndicator({
  currentPlayerName,
  currentPlayerColor,
  isYourTurn = false,
}: TurnIndicatorProps) {
  return (
    <div
      className={`turn-indicator turn-indicator-${currentPlayerColor}`}
      aria-live="polite"
    >
      <div className="turn-indicator-left">
        <span className={`turn-color-dot ${currentPlayerColor}`} />

        <div>
          <span className="turn-label">Current Turn</span>
          <strong>{getDisplayNameForColor(currentPlayerName, currentPlayerColor)}</strong>
        </div>
      </div>

      <div className="turn-indicator-right">
        <span>{COLOR_LABEL[currentPlayerColor]}</span>
        {isYourTurn && <b>Your turn</b>}
      </div>
    </div>
  );
}

export default TurnIndicator;

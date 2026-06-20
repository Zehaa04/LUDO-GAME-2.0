import "./DiceDisplay.css";

type DiceDisplayProps = {
  diceValue: number | null;
  currentPlayerName: string;
  hasRolledThisTurn: boolean;
  isRolling: boolean;
  backendReady: boolean;
  onRoll: () => void;
  onNextTurn?: () => void;
};

export default function DiceDisplay({
  diceValue,
  currentPlayerName,
  hasRolledThisTurn,
  isRolling,
  backendReady,
  onRoll,
  onNextTurn,
}: DiceDisplayProps) {
  return (
    <div className="dice-section">
      <div className={`dice-display ${isRolling ? "is-rolling" : ""}`}>
        {String.fromCodePoint(0x1f3b2)} {diceValue ?? "Ready"}
      </div>

      <div className="last-roll-info">
        {!backendReady
          ? "Backend game is being prepared"
          : hasRolledThisTurn
          ? `${currentPlayerName} rolled ${diceValue}`
          : `${currentPlayerName}, roll the dice`}
      </div>

      {!hasRolledThisTurn ? (
        <button
          type="button"
          className="dice-button"
          onClick={onRoll}
          disabled={isRolling || !backendReady}
        >
          {!backendReady
            ? "Creating Game..."
            : isRolling
            ? "Rolling..."
            : "Roll Dice"}
        </button>
      ) : (
        <button
          type="button"
          className="dice-button"
          onClick={onNextTurn}
          disabled={!backendReady || !onNextTurn}
        >
          Next Turn
        </button>
      )}
    </div>
  );
}
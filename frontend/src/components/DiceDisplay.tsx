type DiceDisplayProps = {
  diceValue: number | null;
  currentPlayerName: string;
  hasRolledThisTurn: boolean;
  isRolling: boolean;
  backendReady?: boolean;
  onRoll: () => void;
  onNextTurn: () => void;
};

const diceSymbols: Record<number, string> = {
  1: "⚀",
  2: "⚁",
  3: "⚂",
  4: "⚃",
  5: "⚄",
  6: "⚅",
};

export default function DiceDisplay({
  diceValue,
  currentPlayerName,
  hasRolledThisTurn,
  isRolling,
  backendReady = true,
  onRoll,
  onNextTurn,
}: DiceDisplayProps) {
  const canRoll = backendReady && !isRolling && !hasRolledThisTurn;
  const canNextTurn = backendReady && !isRolling && hasRolledThisTurn;

  return (
    <div className="dice-section">
      <div className="dice-display" aria-live="polite">
        <span>{isRolling ? "🎲" : diceValue ? diceSymbols[diceValue] : "🎲"}</span>
        <strong>{isRolling ? "..." : diceValue ?? "-"}</strong>
      </div>

      <button
        type="button"
        className="dice-button"
        onClick={onRoll}
        disabled={!canRoll}
      >
        {isRolling ? "Rolling..." : `Roll Dice for ${currentPlayerName}`}
      </button>

      {hasRolledThisTurn && (
        <button
          type="button"
          className="dice-button"
          onClick={onNextTurn}
          disabled={!canNextTurn}
        >
          Next Turn
        </button>
      )}

      <p className="last-roll-info">
        {!backendReady
          ? "Connecting to game..."
          : diceValue
            ? `${currentPlayerName} rolled ${diceValue}`
            : `${currentPlayerName}, roll the dice`}
      </p>
    </div>
  );
}

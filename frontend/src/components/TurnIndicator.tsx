import "./TurnIndicator.css";

type TurnIndicatorProps = {
  currentPlayerName: string;
  currentPlayerColor: "red" | "green" | "yellow" | "blue";
  isYourTurn?: boolean;
};

export default function TurnIndicator({
  currentPlayerName,
  currentPlayerColor,
  isYourTurn = true,
}: TurnIndicatorProps) {
  return (
    <div className={`turn-indicator ${currentPlayerColor}`}>
      <div className="turn-dot" />

      <div>
        <p className="turn-label">{isYourTurn ? "Your Turn" : "Waiting"}</p>
        <h3>
          {isYourTurn
            ? `${currentPlayerName}, roll the dice`
            : `Waiting for ${currentPlayerName}...`}
        </h3>
      </div>
    </div>
  );
}

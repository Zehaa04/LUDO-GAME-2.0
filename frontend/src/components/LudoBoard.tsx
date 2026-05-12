import { useState } from "react";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { createNewGame, playTurn } from "../game/ludoRules";

type Color = "red" | "green" | "yellow" | "blue";

const players: Record<Color, { name: string; avatar: string }> = {
  red: { name: "Fox", avatar: foxAvatar },
  green: { name: "Turtle", avatar: turtleAvatar },
  yellow: { name: "Rabbit", avatar: rabbitAvatar },
  blue: { name: "Owl", avatar: owlAvatar },
};

function Token({ color }: { color: Color }) {
  return (
    <div className={`ludo-token ${color}`}>
      <img src={players[color].avatar} alt={players[color].name} />
    </div>
  );
}

function Star() {
  return <span className="ludo-star">★</span>;
}

export default function LudoBoard() {
  const [game, setGame] = useState(createNewGame());
  const currentPlayer = game.players[game.currentPlayerIndex];

  const handleRoll = () => {
    const updatedGame = playTurn(structuredClone(game), 0);
    setGame(updatedGame);
  };

  const startFields = new Set(["6-1", "1-8", "8-13", "13-6"]);

  const stars = new Set([
    "0-6",
    "1-8",
    "6-1",
    "8-0",
    "6-13",
    "8-13",
    "13-6",
    "14-8",
  ]);

  const tokenMap: Record<string, Color> = {
    "1-1": "red",
    "1-4": "red",
    "4-1": "red",
    "4-4": "red",

    "1-10": "green",
    "1-13": "green",
    "4-10": "green",
    "4-13": "green",

    "10-1": "yellow",
    "10-4": "yellow",
    "13-1": "yellow",
    "13-4": "yellow",

    "10-10": "blue",
    "10-13": "blue",
    "13-10": "blue",
    "13-13": "blue",
  };

  const cells = Array.from({ length: 225 }, (_, i) => {
    const row = Math.floor(i / 15);
    const col = i % 15;
    const key = `${row}-${col}`;

    let className = "cell";

    const redBase = row < 6 && col < 6;
    const greenBase = row < 6 && col > 8;
    const yellowBase = row > 8 && col < 6;
    const blueBase = row > 8 && col > 8;

    const verticalPath = col >= 6 && col <= 8 && (row < 6 || row > 8);
    const horizontalPath = row >= 6 && row <= 8 && (col < 6 || col > 8);
    const center = row >= 6 && row <= 8 && col >= 6 && col <= 8;

    if (redBase) className += " base red-base";
    else if (greenBase) className += " base green-base";
    else if (yellowBase) className += " base yellow-base";
    else if (blueBase) className += " base blue-base";
    else if (center) className += " center";
    else if (verticalPath || horizontalPath) className += " path";
    else className += " blank";

    if (row === 7 && col >= 2 && col <= 5) className += " red-home";
    if (col === 7 && row >= 2 && row <= 5) className += " green-home";
    if (row === 7 && col >= 9 && col <= 12) className += " yellow-home";
    if (col === 7 && row >= 9 && row <= 12) className += " blue-home";

    if (startFields.has(key)) className += " start-field";

    const tokenColor = tokenMap[key];

    return (
      <div key={key} className={className}>
        {stars.has(key) && <Star />}
        {tokenColor && <Token color={tokenColor} />}
        {row === 7 && col === 7 && <span className="crown">♕</span>}
      </div>
    );
  });

  return (
    <div className="game-board-page">
      <main className="board-area">
        <div className="premium-board-frame">
          <div className="premium-ludo-board">{cells}</div>
        </div>
      </main>

      <aside className="side-hud">
        <div className="hud-title">
          <h2>Game Board</h2>
        </div>

        <div className={`current-player ${currentPlayer.color}`}>
          <div className="current-label">Current Turn</div>
          <div className="current-name">
            {players[currentPlayer.color].name}
          </div>
        </div>

        <div className="dice-section">
          <div className="dice-display">🎲 {game.diceValue ?? "-"}</div>

          <button className="dice-button" onClick={handleRoll}>
            Roll Dice
          </button>
        </div>

        <div className="score-row">
          {game.players.map((player) => (
            <div key={player.color} className={`score-card ${player.color}`}>
              <img
                src={players[player.color].avatar}
                alt={players[player.color].name}
              />

              <div className="score-info">
                <strong>{players[player.color].name}</strong>
                <span>Score: {player.score}</span>
                <span>XP: {player.xp}</span>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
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

  const stars = new Set([
    "2-6",
    "6-12",
    "8-2",
    "12-8",
    "6-1",
    "1-8",
    "8-13",
    "13-6",
  ]);

  const arrows: Record<string, { symbol: string; color: Color }> = {
    "7-0": { symbol: "→", color: "blue" },
    "0-7": { symbol: "↓", color: "yellow" },
    "7-14": { symbol: "←", color: "green" },
    "14-7": { symbol: "↑", color: "red" },
  };

  const tokenMap: Record<string, Color> = {
    "1-1": "blue",
    "1-4": "blue",
    "4-1": "blue",
    "4-4": "blue",

    "1-10": "yellow",
    "1-13": "yellow",
    "4-10": "yellow",
    "4-13": "yellow",

    "10-1": "red",
    "10-4": "red",
    "13-1": "red",
    "13-4": "red",

    "10-10": "green",
    "10-13": "green",
    "13-10": "green",
    "13-13": "green",
  };

  const cells = Array.from({ length: 225 }, (_, i) => {
    const row = Math.floor(i / 15);
    const col = i % 15;
    const key = `${row}-${col}`;

    let className = "cell";

    const topLeftBase = row < 6 && col < 6;
    const topRightBase = row < 6 && col > 8;
    const bottomLeftBase = row > 8 && col < 6;
    const bottomRightBase = row > 8 && col > 8;

    const verticalPath = col >= 6 && col <= 8 && (row < 6 || row > 8);
    const horizontalPath = row >= 6 && row <= 8 && (col < 6 || col > 8);
    const center = row >= 6 && row <= 8 && col >= 6 && col <= 8;

    if (topLeftBase) className += " base blue-base";
    else if (topRightBase) className += " base yellow-base";
    else if (bottomLeftBase) className += " base red-base";
    else if (bottomRightBase) className += " base green-base";
    else if (center) className += " center";
    else if (verticalPath || horizontalPath) className += " path";
    else className += " blank";

    if (row === 7 && col >= 1 && col <= 5) className += " blue-home";
    if (col === 7 && row >= 1 && row <= 5) className += " yellow-home";
    if (row === 7 && col >= 9 && col <= 13) className += " green-home";
    if (col === 7 && row >= 9 && row <= 13) className += " red-home";

    if (row === 7 && col === 7) className += " finish-cell";

    const tokenColor = tokenMap[key];
    const arrow = arrows[key];

    return (
      <div key={key} className={className}>
        {stars.has(key) && <Star />}

        {arrow && (
          <span className={`ludo-arrow arrow-${arrow.color}`}>
            {arrow.symbol}
          </span>
        )}

        {tokenColor && <Token color={tokenColor} />}

        {row === 7 && col === 7 && (
          <div className="finish-square">
            <div className="finish-part finish-yellow"></div>
            <div className="finish-part finish-green"></div>
            <div className="finish-part finish-red"></div>
            <div className="finish-part finish-blue"></div>
            <span className="crown">♕</span>
          </div>
        )}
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
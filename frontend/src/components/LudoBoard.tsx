import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { createNewGame, type GameSettings } from "../game/ludoRules";

type Color = "red" | "green" | "yellow" | "blue";

const players: Record<Color, { name: string; avatar: string }> = {
  red: { name: "Fox", avatar: foxAvatar },
  green: { name: "Turtle", avatar: turtleAvatar },
  yellow: { name: "Rabbit", avatar: rabbitAvatar },
  blue: { name: "Owl", avatar: owlAvatar },
};

function Token({ color }: { color: Color }) {
  return (
    <div
      className={`ludo-token ${color}`}
      aria-label={`${players[color].name} piece`}
      title={`${players[color].name} piece`}
    />
  );
}

function Star() {
  return <span className="ludo-star">{"\u2605"}</span>;
}

function getPlayerCount() {
  const savedPlayerCount = Number(localStorage.getItem("player-count"));

  if ([2, 3, 4].includes(savedPlayerCount)) {
    return savedPlayerCount;
  }

  return 4;
}

function getSavedSettings(): Partial<GameSettings> {
  const savedSettings = localStorage.getItem("ludo-settings");

  if (!savedSettings) {
    return {};
  }

  try {
    return JSON.parse(savedSettings);
  } catch {
    return {};
  }
}

function getSavedLevel() {
  return localStorage.getItem("ludo-level") || "0";
}

function getSavedRoomCode() {
  return (
    localStorage.getItem("room-code") ||
    localStorage.getItem("joined-room") ||
    "Local Game"
  );
}

export default function LudoBoard() {
  const navigate = useNavigate();

  const [game, setGame] = useState(() =>
    createNewGame(getPlayerCount(), getSavedSettings())
  );

  const [lastRolledPlayer, setLastRolledPlayer] = useState<Color | null>(null);
  const [hasRolledThisTurn, setHasRolledThisTurn] = useState(false);
  const [winner, setWinner] = useState<Color | null>(null);

  const currentPlayer = game.players[game.currentPlayerIndex];
  const selectedLevel = getSavedLevel();
  const roomCode = getSavedRoomCode();

  useEffect(() => {
    if (!localStorage.getItem("ludo-user")) {
      localStorage.setItem("ludo-session-expired", "true");
      navigate("/", { replace: true });
    }
  }, [navigate]);

  const activeColors = new Set<Color>(
    game.players.map((player) => player.color)
  );

  const isInactiveColor = (color: Color) => !activeColors.has(color);

  const handleBackToLobby = () => {
    localStorage.removeItem("joined-room");
    localStorage.removeItem("room-code");
    navigate("/lobby");
  };

  const handleRoll = () => {
    if (winner) return;

    const rollingPlayer = game.players[game.currentPlayerIndex];
    const dice = Math.floor(Math.random() * 6) + 1;

    setLastRolledPlayer(rollingPlayer.color);
    setHasRolledThisTurn(true);

    setGame({
      ...game,
      diceValue: dice,
    });
  };

  const handleNextTurn = () => {
    if (winner) return;

    setHasRolledThisTurn(false);
    setLastRolledPlayer(null);

    setGame({
      ...game,
      diceValue: null,
      currentPlayerIndex: (game.currentPlayerIndex + 1) % game.players.length,
    });
  };

  const handleDemoWin = () => {
    setWinner(currentPlayer.color);
  };

  const handlePlayAgain = () => {
    setWinner(null);
    setLastRolledPlayer(null);
    setHasRolledThisTurn(false);
    setGame(createNewGame(getPlayerCount(), getSavedSettings()));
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
    "7-0": { symbol: "\u2192", color: "blue" },
    "0-7": { symbol: "\u2193", color: "yellow" },
    "7-14": { symbol: "\u2190", color: "green" },
    "14-7": { symbol: "\u2191", color: "red" },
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
    let ownerColor: Color | null = null;

    const topLeftBase = row < 6 && col < 6;
    const topRightBase = row < 6 && col > 8;
    const bottomLeftBase = row > 8 && col < 6;
    const bottomRightBase = row > 8 && col > 8;

    const verticalPath = col >= 6 && col <= 8 && (row < 6 || row > 8);
    const horizontalPath = row >= 6 && row <= 8 && (col < 6 || col > 8);
    const center = row >= 6 && row <= 8 && col >= 6 && col <= 8;

    if (topLeftBase) {
      className += " base blue-base";
      ownerColor = "blue";
    } else if (topRightBase) {
      className += " base yellow-base";
      ownerColor = "yellow";
    } else if (bottomLeftBase) {
      className += " base red-base";
      ownerColor = "red";
    } else if (bottomRightBase) {
      className += " base green-base";
      ownerColor = "green";
    } else if (center) {
      className += " center";
    } else if (verticalPath || horizontalPath) {
      className += " path";
    } else {
      className += " blank";
    }

    if (row === 7 && col >= 1 && col <= 5) {
      className += " blue-home";
      ownerColor = "blue";
    }

    if (col === 7 && row >= 1 && row <= 5) {
      className += " yellow-home";
      ownerColor = "yellow";
    }

    if (row === 7 && col >= 9 && col <= 13) {
      className += " green-home";
      ownerColor = "green";
    }

    if (col === 7 && row >= 9 && row <= 13) {
      className += " red-home";
      ownerColor = "red";
    }

    if (ownerColor && isInactiveColor(ownerColor)) {
      className += " inactive-player-area";
    }

    if (row === 7 && col === 7) {
      className += " finish-cell";
    }

    const tokenColor = tokenMap[key];
    const arrow = arrows[key];

    return (
      <div key={key} className={className}>
        {stars.has(key) && !game.settings.noSafeSpaces && <Star />}

        {arrow && (
          <span
            className={`ludo-arrow arrow-${arrow.color} ${
              isInactiveColor(arrow.color) ? "inactive-board-detail" : ""
            }`}
          >
            {arrow.symbol}
          </span>
        )}

        {tokenColor && <Token color={tokenColor} />}

        {row === 7 && col === 7 && (
          <div className="finish-square">
            <div
              className={`finish-part finish-yellow ${
                isInactiveColor("yellow") ? "inactive-finish-part" : ""
              }`}
            />

            <div
              className={`finish-part finish-green ${
                isInactiveColor("green") ? "inactive-finish-part" : ""
              }`}
            />

            <div
              className={`finish-part finish-red ${
                isInactiveColor("red") ? "inactive-finish-part" : ""
              }`}
            />

            <div
              className={`finish-part finish-blue ${
                isInactiveColor("blue") ? "inactive-finish-part" : ""
              }`}
            />

            <span className="crown">{"\u2655"}</span>
          </div>
        )}
      </div>
    );
  });

  return (
    <div className="game-board-page">
      {winner && (
        <div className="post-game-overlay">
          <div className={`post-game-card ${winner}`}>
            <span className="winner-avatar">
              <img src={players[winner].avatar} alt={players[winner].name} />
            </span>

            <p className="winner-label">Game Finished</p>
            <h1>{players[winner].name} Wins!</h1>
            <p>
              Great match. You can start again or return to the lobby and create
              a new game.
            </p>

            <div className="post-game-actions">
              <button onClick={handlePlayAgain}>Play Again</button>
              <button onClick={handleBackToLobby}>Back to Lobby</button>
            </div>
          </div>
        </div>
      )}

      <aside className="score-panel">
        <div className="score-panel-title">
          <h3>Score Board</h3>
          <span>Room {roomCode}</span>
        </div>

        <div className="score-row">
          {game.players.map((player) => (
            <div
              key={player.color}
              className={`score-card ${player.color} ${
                player.color === currentPlayer.color ? "active-score-card" : ""
              }`}
            >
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

      <main className="board-area">
        <div className="premium-board-frame">
          <div
            className={`premium-ludo-board ${
              game.settings.noSafeSpaces ? "no-safe-spaces-board" : ""
            }`}
          >
            {cells}
          </div>
        </div>
      </main>

      <aside className="side-hud">
        <div className="hud-title">
          <div>
            <h2>Game Board</h2>
            <span className="room-code-pill">Room {roomCode}</span>
          </div>

          <button className="back-lobby-btn" onClick={handleBackToLobby}>
            Back to Lobby
          </button>
        </div>

        <div className={`current-player ${currentPlayer.color}`}>
          <div className="current-label">Current Turn</div>
          <div className="current-name">
            {players[currentPlayer.color].name}
          </div>
        </div>

        <div className="rules-box">
          <div className="rules-box-title">
            <strong>Level {selectedLevel}</strong>
            <span>Active Rules</span>
          </div>

          <div className="rule-tags">
            {game.settings.randomEvents && <span>Random Events</span>}
            {game.settings.noSafeSpaces && <span>No Safe Spaces</span>}
            {game.settings.friendlyFire && <span>Friendly Fire</span>}
            {game.settings.restrictedMovement && <span>Restricted Movement</span>}

            {!game.settings.randomEvents &&
              !game.settings.noSafeSpaces &&
              !game.settings.friendlyFire &&
              !game.settings.restrictedMovement && <span>Basic Rules</span>}
          </div>
        </div>

        <div className="dice-section">
          <div className="dice-display">
            {String.fromCodePoint(0x1f3b2)} {game.diceValue ?? "Ready"}
          </div>

          <div className="last-roll-info">
            {lastRolledPlayer && hasRolledThisTurn
              ? `${players[lastRolledPlayer].name} rolled ${game.diceValue}`
              : `${players[currentPlayer.color].name} can roll now`}
          </div>

          {!hasRolledThisTurn ? (
            <button className="dice-button" onClick={handleRoll} disabled={!!winner}>
              {players[currentPlayer.color].name} Roll Dice
            </button>
          ) : (
            <button className="dice-button" onClick={handleNextTurn} disabled={!!winner}>
              Next Turn
            </button>
          )}

          <button className="finish-demo-btn" onClick={handleDemoWin}>
            Finish Game
          </button>
        </div>
      </aside>
    </div>
  );
}

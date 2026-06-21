import { useState } from "react";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { createNewGame, type GameSettings } from "../game/ludoRules";

import DiceDisplay from "./DiceDisplay";
import TurnIndicator from "./TurnIndicator";

import {
  createGame,
  getGame,
  rollDice,
  movePiece,
  skipMove,
} from "../services/gameApi";

import {
  joinGameRoom,
  removeGameSocketListeners,
  subscribeToGameUpdates,
} from "../services/gameSocket";

import { playGameSound } from "../services/soundEffects";
import type { GameSnapshot } from "../types/gameSnapshot";
import { backendTileToCell } from "../utils/backendTileToCell";

type Color = "red" | "green" | "yellow" | "blue";

type PieceOnBoard = {
  color: Color;
  pieceId: number;
  tileId?: string;
  playerName?: string;
};

const FINISHED_POSITION = 999;

const players: Record<Color, { name: string; avatar: string }> = {
  red: { name: "Fox", avatar: foxAvatar },
  green: { name: "Turtle", avatar: turtleAvatar },
  yellow: { name: "Rabbit", avatar: rabbitAvatar },
  blue: { name: "Owl", avatar: owlAvatar },
};

const homeCells: Record<Color, string[]> = {
  red: ["1-1", "1-4", "4-1", "4-4"],
  blue: ["1-10", "1-13", "4-10", "4-13"],
  green: ["10-1", "10-4", "13-1", "13-4"],
  yellow: ["10-10", "10-13", "13-10", "13-13"],
};

const mainRoute: string[] = [
  "1-6",
  "2-6",
  "3-6",
  "4-6",
  "5-6",
  "6-5",
  "6-4",
  "6-3",
  "6-2",
  "6-1",
  "6-0",
  "7-0",
  "8-0",
  "8-1",
  "8-2",
  "8-3",
  "8-4",
  "8-5",
  "9-6",
  "10-6",
  "11-6",
  "12-6",
  "13-6",
  "14-6",
  "14-7",
  "14-8",
  "13-8",
  "12-8",
  "11-8",
  "10-8",
  "9-8",
  "8-9",
  "8-10",
  "8-11",
  "8-12",
  "8-13",
  "8-14",
  "7-14",
  "6-14",
  "6-13",
  "6-12",
  "6-11",
  "6-10",
  "6-9",
  "5-8",
  "4-8",
  "3-8",
  "2-8",
  "1-8",
  "0-8",
  "0-7",
  "0-6",
];

function createPath(startCell: string, homePath: string[]) {
  const startIndex = mainRoute.indexOf(startCell);

  if (startIndex === -1) {
    return [...mainRoute, ...homePath];
  }

  return [
    ...mainRoute.slice(startIndex),
    ...mainRoute.slice(0, startIndex),
    ...homePath,
  ];
}

const boardPaths: Record<Color, string[]> = {
  red: createPath("1-6", [
    "1-7",
    "2-7",
    "3-7",
    "4-7",
    "5-7",
    "6-7",
    "7-7",
  ]),

  blue: createPath("6-13", [
    "7-13",
    "7-12",
    "7-11",
    "7-10",
    "7-9",
    "7-8",
    "7-7",
  ]),

  green: createPath("8-1", [
    "7-1",
    "7-2",
    "7-3",
    "7-4",
    "7-5",
    "7-6",
    "7-7",
  ]),

  yellow: createPath("13-8", [
    "13-7",
    "12-7",
    "11-7",
    "10-7",
    "9-7",
    "8-7",
    "7-7",
  ]),
};

const safeSpaces = new Set([
  "2-6",
  "1-8",
  "6-1",
  "8-2",
  "6-12",
  "8-13",
  "13-6",
  "12-8",
]);

type TokenProps = {
  color: Color;
  pieceId?: number;
  isMovable?: boolean;
  isSelected?: boolean;
  isInvalid?: boolean;
  isGoalAnimation?: boolean;
  isCapturedAnimation?: boolean;
  onClick?: (pieceId: number, color: Color) => void;
};

function Token({
  color,
  pieceId,
  isMovable = false,
  isSelected = false,
  isInvalid = false,
  isGoalAnimation = false,
  isCapturedAnimation = false,
  onClick,
}: TokenProps) {
  const clickable = isMovable && pieceId !== undefined && Boolean(onClick);

  return (
    <div
      className={`ludo-token ${color} ${isMovable ? "playable" : ""} ${
        isSelected ? "selected" : ""
      } ${isInvalid ? "invalid" : ""} ${
        isGoalAnimation ? "goal-animation" : ""
      } ${isCapturedAnimation ? "captured-animation" : ""}`}
      aria-label={`${players[color].name} piece`}
      title={`${players[color].name} piece`}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={() => {
        if (!clickable || pieceId === undefined || !onClick) return;
        onClick(pieceId, color);
      }}
      onKeyDown={(event) => {
        if (!clickable || pieceId === undefined || !onClick) return;

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick(pieceId, color);
        }
      }}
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

export default function LudoBoard() {
  const navigate = useNavigate();

  const [game, setGame] = useState(() =>
    createNewGame(getPlayerCount(), getSavedSettings())
  );

  const [backendSnapshot, setBackendSnapshot] = useState<GameSnapshot | null>(
    null
  );

  const [piecePositions, setPiecePositions] = useState<Record<string, number>>(
    () => createInitialPiecePositions()
  );

  const [backendGameId, setBackendGameId] = useState(() =>
    getSavedBackendGameId()
  );

  const [lastRolledPlayer, setLastRolledPlayer] = useState<Color | null>(null);
  const [hasRolledThisTurn, setHasRolledThisTurn] = useState(false);

  const currentPlayer = game.players[game.currentPlayerIndex];
  const selectedLevel = getSavedLevel();

  const activeColors = new Set<Color>(
    game.players.map((player) => player.color)
  );

  const allPieces: PieceOnBoard[] = useMemo(() => {
    if (backendSnapshot) {
      return backendSnapshot.players.flatMap((player) =>
        player.figures.map((figure) => ({
          color: player.color,
          pieceId: figure.id,
          tileId: figure.currentTileId,
          playerName: player.name,
        }))
      );
    }

    return (Object.keys(players) as Color[]).flatMap((color) =>
      [0, 1, 2, 3].map((pieceId) => ({
        color,
        pieceId,
      }))
    );
  }, [backendSnapshot]);

  const isInactiveColor = (color: Color) => !activeColors.has(color);

  const handleBackToLobby = () => {
    localStorage.removeItem("joined-room");
    localStorage.removeItem("room-code");
    navigate("/lobby");
  };

  const handleRoll = () => {
    const rollingPlayer = game.players[game.currentPlayerIndex];
    const dice = Math.floor(Math.random() * 6) + 1;

    setLastRolledPlayer(rollingPlayer.color);
    setHasRolledThisTurn(true);

    setGame((previousGame) => ({
      ...previousGame,
      diceValue: dice,
    });
  };

  const handleNextTurn = () => {
    setHasRolledThisTurn(false);
    setLastRolledPlayer(null);

    setGame({
      ...game,
      diceValue: null,
      currentPlayerIndex: (game.currentPlayerIndex + 1) % game.players.length,
    });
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
      className += " base red-base";
      ownerColor = "red";
    } else if (topRightBase) {
      className += " base blue-base";
      ownerColor = "blue";
    } else if (bottomLeftBase) {
      className += " base green-base";
      ownerColor = "green";
    } else if (bottomRightBase) {
      className += " base yellow-base";
      ownerColor = "yellow";
    } else if (center) {
      className += " center";
    } else if (verticalPath || horizontalPath) {
      className += " path";
    } else {
      className += " blank";
    }

    if (col === 7 && row >= 1 && row <= 5) {
      className += " red-home";
      ownerColor = "red";
    }

    if (row === 7 && col >= 9 && col <= 13) {
      className += " blue-home";
      ownerColor = "blue";
    }

    if (row === 7 && col >= 1 && col <= 5) {
      className += " green-home";
      ownerColor = "green";
    }

    if (col === 7 && row >= 9 && row <= 13) {
      className += " yellow-home";
      ownerColor = "yellow";
    }

    if (ownerColor && isInactiveColor(ownerColor)) {
      className += " inactive-player-area";
    }

    if (row === 7 && col === 7) {
      className += " finish-cell";
    }

    const arrow = arrows[key];
    const piecesOnCell = getPiecesForCell(key);

    return (
      <div key={key} className={className}>
        {safeSpaces.has(key) && !game.settings.noSafeSpaces && <Star />}

        {arrow && (
          <span
            className={`ludo-arrow arrow-${arrow.color} ${
              isInactiveColor(arrow.color) ? "inactive-board-detail" : ""
            }`}
          >
            {arrow.symbol}
          </span>
        )}

        {row === 7 && col === 7 && (
          <div className="finish-square">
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

            <div
              className={`finish-part finish-green ${
                isInactiveColor("green") ? "inactive-finish-part" : ""
              }`}
            />

            <div
              className={`finish-part finish-yellow ${
                isInactiveColor("yellow") ? "inactive-finish-part" : ""
              }`}
            />

            <span className="crown">{"\u2655"}</span>
          </div>
        )}

        {piecesOnCell.length > 0 && (
          <div className="token-stack">
            {piecesOnCell.map((piece) => {
              const pieceKey = getPieceKey(piece.color, piece.pieceId);

              return (
                <Token
                  key={pieceKey}
                  color={piece.color}
                  pieceId={piece.pieceId}
                  isMovable={
                    !isMoving &&
                    (backendSnapshot
                      ? canMovePieceBackendSimple(piece)
                      : canMovePieceLocal(piece.color, piece.pieceId))
                  }
                  isSelected={selectedPieceKey === pieceKey}
                  isInvalid={invalidPieceKey === pieceKey}
                  isGoalAnimation={goalAnimationPieceKey === pieceKey}
                  isCapturedAnimation={capturedAnimationPieceKey === pieceKey}
                  onClick={handlePieceClick}
                />
              );
            })}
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
          {displayPlayers.map((player) => {
            const playerScore = getDisplayScore(player.name, player.color);

            return (
              <div
                key={player.color}
                className={`score-card ${player.color} ${
                  player.color === displayCurrentPlayerColor
                    ? "active-score-card"
                    : ""
                }`}
              >
                <img
                  src={players[player.color].avatar}
                  alt={players[player.color].name}
                />

                <div className="score-info">
                  <strong>{player.name}</strong>
                  <span>Score: {playerScore.score}</span>
                  <span>XP: {playerScore.xp}</span>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      <main className="board-area">
        <div className="board-stack">
          <TurnIndicator
            currentPlayerName={displayCurrentPlayerName}
            currentPlayerColor={displayCurrentPlayerColor}
            isYourTurn={true}
          />

          <div className="premium-board-frame">
            <div
              className={`premium-ludo-board ${
                game.settings.noSafeSpaces ? "no-safe-spaces-board" : ""
              }`}
            >
              {cells}
            </div>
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

        {connectionError && (
          <div className="rules-box">
            <div className="rules-box-title">
              <strong>Message</strong>
              <span>Status</span>
            </div>

            <div className="rule-tags">
              <span>{connectionError}</span>
            </div>
          </div>
        )}

        <div className={`current-player ${displayCurrentPlayerColor}`}>
          <div className="current-label">Current Turn</div>
          <div className="current-name">{displayCurrentPlayerName}</div>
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
            {game.settings.restrictedMovement && (
              <span>Restricted Movement</span>
            )}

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
            <button className="dice-button" onClick={handleRoll}>
              {players[currentPlayer.color].name} Roll Dice
            </button>
          ) : (
            <button className="dice-button" onClick={handleNextTurn}>
              Next Turn
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

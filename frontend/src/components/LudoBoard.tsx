import { useEffect, useMemo, useState } from "react";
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

function getPieceKey(color: Color, pieceId: number) {
  return `${color}-${pieceId}`;
}

function createInitialPiecePositions() {
  const positions: Record<string, number> = {};

  (Object.keys(players) as Color[]).forEach((color) => {
    [0, 1, 2, 3].forEach((pieceId) => {
      positions[getPieceKey(color, pieceId)] = -1;
    });
  });

  return positions;
}

function canUseBackendGame(value: any): value is GameSnapshot {
  return (
    value &&
    typeof value.gameId === "string" &&
    typeof value.currentPlayerName === "string" &&
    Array.isArray(value.players)
  );
}

function getSavedBackendGameId() {
  const savedGameId = localStorage.getItem("game-id");

  if (!savedGameId) {
    return "";
  }

  const invalidLobbyIds = [
    "online-match",
    "classic-room",
    "fast-match",
    "friends-lobby",
    "room-1",
    "room-2",
    "room-3",
  ];

  if (invalidLobbyIds.includes(savedGameId)) {
    localStorage.removeItem("game-id");
    return "";
  }

  return savedGameId;
}

export default function LudoBoard() {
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
  const [isRolling, setIsRolling] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [isCreatingBackendGame, setIsCreatingBackendGame] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [selectedPieceKey, setSelectedPieceKey] = useState<string | null>(null);
  const [invalidPieceKey, setInvalidPieceKey] = useState<string | null>(null);
  const [goalAnimationPieceKey, setGoalAnimationPieceKey] =
    useState<string | null>(null);
  const [capturedAnimationPieceKey, setCapturedAnimationPieceKey] =
    useState<string | null>(null);

  const [sixCounter, setSixCounter] = useState<Record<Color, number>>({
    red: 0,
    green: 0,
    yellow: 0,
    blue: 0,
  });

  const [restrictedMovedPieces, setRestrictedMovedPieces] = useState<string[]>(
    []
  );

  const currentPlayer = game.players[game.currentPlayerIndex];
  const selectedLevel = getSavedLevel();

  const backendCurrentPlayer = backendSnapshot?.players.find(
    (player) => player.name === backendSnapshot.currentPlayerName
  );

  const displayCurrentPlayerColor =
    backendCurrentPlayer?.color ?? currentPlayer.color;

  const displayCurrentPlayerName =
    backendSnapshot?.currentPlayerName ?? players[currentPlayer.color].name;

  const displayDiceValue = backendSnapshot
    ? backendSnapshot.lastDiceValue
    : game.diceValue;

  const displayHasRolledThisTurn = backendSnapshot
    ? typeof backendSnapshot.lastDiceValue === "number"
    : hasRolledThisTurn;

  const displayPlayers = backendSnapshot
    ? backendSnapshot.players
    : game.players.map((player) => ({
        name: players[player.color].name,
        color: player.color,
      }));

  const getDisplayScore = (playerName: string, color: Color) => {
    if (backendSnapshot?.scores) {
      const backendScore = backendSnapshot.scores.find(
        (score) => score.playerName === playerName
      );

      return {
        score: backendScore?.score ?? 0,
        xp: backendScore?.xp ?? 0,
      };
    }

    const localPlayer = game.players.find((player) => player.color === color);

    return {
      score: localPlayer?.score ?? 0,
      xp: localPlayer?.xp ?? 0,
    };
  };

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

  const getCellForPiece = (piece: PieceOnBoard) => {
    if (piece.tileId) {
      return backendTileToCell(piece.tileId);
    }

    const pieceKey = getPieceKey(piece.color, piece.pieceId);
    const position = piecePositions[pieceKey] ?? -1;

    if (position === -1) {
      return homeCells[piece.color][piece.pieceId];
    }

    if (
      position === FINISHED_POSITION ||
      position >= boardPaths[piece.color].length - 1
    ) {
      return "7-7";
    }

    return boardPaths[piece.color][position] ?? "7-7";
  };

  const getPiecesForCell = (cellKey: string) => {
    return allPieces.filter((piece) => getCellForPiece(piece) === cellKey);
  };

  const getPiecesOnRouteCell = (cellKey: string) => {
    return allPieces.filter(({ color, pieceId }) => {
      const pieceKey = getPieceKey(color, pieceId);
      const position = piecePositions[pieceKey] ?? -1;

      if (position === -1) return false;
      if (position === FINISHED_POSITION) return false;
      if (position >= boardPaths[color].length - 1) return false;

      return getCellForPiece({ color, pieceId }) === cellKey;
    });
  };

  const isSafeCell = (cellKey: string) => {
    if (game.settings.noSafeSpaces) return false;
    return safeSpaces.has(cellKey);
  };

  const isDestinationPosition = (color: Color, position: number) => {
    return (
      position === FINISHED_POSITION ||
      position >= boardPaths[color].length - 1
    );
  };

  const isPieceFinished = (color: Color, pieceId: number) => {
    const pieceKey = getPieceKey(color, pieceId);
    const position = piecePositions[pieceKey] ?? -1;

    return (
      position === FINISHED_POSITION ||
      position >= boardPaths[color].length - 1
    );
  };

  const isPieceInHomeArea = (piece: PieceOnBoard) => {
    if (piece.tileId) {
      return piece.tileId.includes("_BASE_");
    }

    const pieceKey = getPieceKey(piece.color, piece.pieceId);
    return (piecePositions[pieceKey] ?? -1) === -1;
  };

  const getTargetCellForPieceBackend = (piece: PieceOnBoard) => {
    if (!backendSnapshot) return null;

    const diceValue = backendSnapshot.lastDiceValue;

    if (typeof diceValue !== "number") {
      return null;
    }

    if (!piece.tileId) {
      return null;
    }

    if (piece.tileId.includes("_BASE_")) {
      if (diceValue !== 6) {
        return null;
      }

      return boardPaths[piece.color][0];
    }

    const currentCell = backendTileToCell(piece.tileId);
    const currentIndex = boardPaths[piece.color].indexOf(currentCell);

    if (currentIndex === -1) {
      return null;
    }

    const targetIndex = currentIndex + diceValue;

    if (targetIndex > boardPaths[piece.color].length - 1) {
      return null;
    }

    if (targetIndex === boardPaths[piece.color].length - 1) {
      return "7-7";
    }

    return boardPaths[piece.color][targetIndex] ?? null;
  };

  const getBackendMoveBlockReason = (piece: PieceOnBoard) => {
    if (!backendSnapshot) {
      return "Backend game is not ready.";
    }

    const diceValue = backendSnapshot.lastDiceValue;

    if (typeof diceValue !== "number") {
      return "Roll the dice first.";
    }

    if (backendSnapshot.isGameOver) {
      return "The game is already over.";
    }

    if (piece.playerName !== backendSnapshot.currentPlayerName) {
      return "This is not the current player's piece.";
    }

    const targetCell = getTargetCellForPieceBackend(piece);

    if (!targetCell) {
      if (piece.tileId?.includes("_BASE_")) {
        return "You need a 6 to move a piece out of B field.";
      }

      return "This move is not possible.";
    }

    if (targetCell === "7-7") {
      return null;
    }

    const piecesOnTarget = allPieces.filter((otherPiece) => {
      const isSamePiece =
        otherPiece.color === piece.color && otherPiece.pieceId === piece.pieceId;

      if (isSamePiece) {
        return false;
      }

      return getCellForPiece(otherPiece) === targetCell;
    });

    if (piecesOnTarget.length === 0) {
      return null;
    }

    const ownPiecesOnTarget = piecesOnTarget.filter(
      (otherPiece) => otherPiece.color === piece.color
    );

    const opponentPiecesOnTarget = piecesOnTarget.filter(
      (otherPiece) => otherPiece.color !== piece.color
    );

    if (ownPiecesOnTarget.length > 0) {
      return "This field is already occupied by your own piece.";
    }

    if (opponentPiecesOnTarget.length > 0 && isSafeCell(targetCell)) {
      return "Opponent is protected on a safe space.";
    }

    if (opponentPiecesOnTarget.length > 1) {
      return "This field is already blocked.";
    }

    return null;
  };

  const updatePlayerScore = (color: Color, scoreDelta: number, xpDelta = 0) => {
    setGame((previousGame) => ({
      ...previousGame,
      players: previousGame.players.map((player) =>
        player.color === color
          ? {
              ...player,
              score: player.score + scoreDelta,
              xp: player.xp + xpDelta,
            }
          : player
      ),
    }));
  };

  const resetPieceToHome = (color: Color, pieceId: number) => {
    const pieceKey = getPieceKey(color, pieceId);

    setPiecePositions((previousPositions) => ({
      ...previousPositions,
      [pieceKey]: -1,
    }));
  };

  const playGoalAnimation = (pieceKey: string, color: Color) => {
    playGameSound("goal");
    setGoalAnimationPieceKey(pieceKey);
    setConnectionError(`${players[color].name} reached the destination box!`);

    window.setTimeout(() => {
      setGoalAnimationPieceKey(null);
    }, 1300);
  };

  const playCaptureAnimation = (
    capturedPieceKey: string,
    capturedColor: Color,
    attackerColor: Color
  ) => {
    playGameSound("capture");
    setCapturedAnimationPieceKey(capturedPieceKey);
    setConnectionError(
      `${players[attackerColor].name} captured ${players[capturedColor].name}. The piece returns to B field.`
    );

    window.setTimeout(() => {
      setCapturedAnimationPieceKey(null);
    }, 1300);
  };

  const resetRestrictedMovementForColor = (color: Color) => {
    setRestrictedMovedPieces((previous) =>
      previous.filter((pieceKey) => !pieceKey.startsWith(`${color}-`))
    );
  };

  const markRestrictedPieceAsMoved = (color: Color, pieceId: number) => {
    if (!game.settings.restrictedMovement) return;

    const pieceKey = getPieceKey(color, pieceId);

    setRestrictedMovedPieces((previous) => {
      const ownPieces = [0, 1, 2, 3].map((id) => getPieceKey(color, id));
      const next = Array.from(new Set([...previous, pieceKey]));
      const allOwnPiecesMoved = ownPieces.every((key) => next.includes(key));

      if (allOwnPiecesMoved) {
        return next.filter((key) => !ownPieces.includes(key));
      }

      return next;
    });
  };

  const isRestrictedPieceBlocked = (color: Color, pieceId: number) => {
    if (!game.settings.restrictedMovement) return false;

    const pieceKey = getPieceKey(color, pieceId);
    return restrictedMovedPieces.includes(pieceKey);
  };

  const getBarrierOnCell = (cellKey: string) => {
    if (cellKey === "7-7") return null;

    const piecesOnCell = getPiecesOnRouteCell(cellKey);

    for (const color of Object.keys(players) as Color[]) {
      const sameColorPieces = piecesOnCell.filter(
        (piece) => piece.color === color
      );

      if (sameColorPieces.length >= 2) {
        return color;
      }
    }

    return null;
  };

  const doesBarrierBlock = (cellKey: string, movingColor: Color) => {
    const barrierColor = getBarrierOnCell(cellKey);

    if (!barrierColor) return false;
    if (barrierColor === movingColor) return false;

    if (game.settings.friendlyFire && game.settings.noSafeSpaces) {
      return false;
    }

    if (game.settings.friendlyFire && !isSafeCell(cellKey)) {
      return false;
    }

    return true;
  };

  const hasBlockingBarrierBetween = (
    color: Color,
    fromPosition: number,
    toPosition: number
  ) => {
    if (fromPosition < 0) return false;

    for (
      let position = fromPosition + 1;
      position <= toPosition;
      position += 1
    ) {
      if (position >= boardPaths[color].length - 1) return false;

      const cellKey = boardPaths[color][position];

      if (doesBarrierBlock(cellKey, color)) {
        return true;
      }
    }

    return false;
  };

  const getMoveBlockReason = (color: Color, pieceId: number) => {
    if (!hasRolledThisTurn) {
      return "Roll the dice first.";
    }

    if (color !== currentPlayer.color) {
      return "This is not the current player's piece.";
    }

    if (typeof game.diceValue !== "number") {
      return "Roll the dice first.";
    }

    if (isPieceFinished(color, pieceId)) {
      return "This piece is already in the destination box.";
    }

    if (isRestrictedPieceBlocked(color, pieceId)) {
      return "Restricted movement: this piece was already moved.";
    }

    const pieceKey = getPieceKey(color, pieceId);
    const currentPosition = piecePositions[pieceKey] ?? -1;

    const aFieldCell = boardPaths[color][0];
    const piecesOnAField = getPiecesOnRouteCell(aFieldCell);
    const ownPiecesOnAField = piecesOnAField.filter(
      (piece) => piece.color === color
    );
    const opponentPiecesOnAField = piecesOnAField.filter(
      (piece) => piece.color !== color
    );

    const ownPiecesInBField = [0, 1, 2, 3].filter((id) => {
      const key = getPieceKey(color, id);
      return (piecePositions[key] ?? -1) === -1;
    });

    const canBringNewPieceOut =
      game.diceValue === 6 &&
      ownPiecesInBField.length > 0 &&
      ownPiecesOnAField.length === 0 &&
      opponentPiecesOnAField.length <= 1 &&
      !isSafeCell(aFieldCell);

    if (currentPosition !== -1 && canBringNewPieceOut) {
      return "You rolled a 6, so you must bring a new piece out of B field first.";
    }

    if (currentPosition === -1) {
      if (game.diceValue !== 6) {
        return "You need a 6 to move a piece out of B field.";
      }

      if (ownPiecesOnAField.length > 0) {
        return "Your start field is already occupied by your own piece.";
      }

      if (opponentPiecesOnAField.length > 0 && isSafeCell(aFieldCell)) {
        return "Opponent is protected on a safe space.";
      }

      if (opponentPiecesOnAField.length > 1) {
        return "This field is already blocked.";
      }

      return null;
    }

    const nextPosition = currentPosition + game.diceValue;

    if (nextPosition > boardPaths[color].length - 1) {
      return "Exact number is required to enter the destination box.";
    }

    const reachesDestination = nextPosition === boardPaths[color].length - 1;

    if (reachesDestination) {
      return null;
    }

    if (hasBlockingBarrierBetween(color, currentPosition, nextPosition)) {
      return "Move blocked by a barrier.";
    }

    const targetCell = boardPaths[color][nextPosition];
    const piecesOnTarget = getPiecesOnRouteCell(targetCell).filter((piece) => {
      return !(piece.color === color && piece.pieceId === pieceId);
    });

    if (piecesOnTarget.length === 0) {
      return null;
    }

    const ownPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color === color
    );

    const opponentPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color !== color
    );

    if (ownPiecesOnTarget.length > 0) {
      return "This field is already occupied by your own piece.";
    }

    if (opponentPiecesOnTarget.length > 0 && isSafeCell(targetCell)) {
      return "Opponent is protected on a safe space.";
    }

    if (opponentPiecesOnTarget.length > 1) {
      return "This field is already blocked.";
    }

    return null;
  };

  const canMovePieceLocal = (color: Color, pieceId: number) => {
    return getMoveBlockReason(color, pieceId) === null;
  };

  const canMovePieceBackendSimple = (piece: PieceOnBoard) => {
    return getBackendMoveBlockReason(piece) === null;
  };

  const goToNextTurnLocally = () => {
    setSelectedPieceKey(null);
    setHasRolledThisTurn(false);
    setLastRolledPlayer(null);
    setConnectionError(null);

    setGame((previousGame) => ({
      ...previousGame,
      diceValue: null,
      currentPlayerIndex:
        (previousGame.currentPlayerIndex + 1) % previousGame.players.length,
    }));
  };

  const stayOnCurrentTurnLocally = () => {
    setSelectedPieceKey(null);
    setHasRolledThisTurn(false);
    setLastRolledPlayer(null);
    setConnectionError(null);

    setGame((previousGame) => ({
      ...previousGame,
      diceValue: null,
    }));
  };

  const applyThirdSixRule = (color: Color) => {
    const movablePiece = [0, 1, 2, 3].find((pieceId) => {
      const pieceKey = getPieceKey(color, pieceId);
      const position = piecePositions[pieceKey] ?? -1;

      return (
        position > -1 &&
        position !== FINISHED_POSITION &&
        !isDestinationPosition(color, position)
      );
    });

    if (movablePiece !== undefined) {
      resetPieceToHome(color, movablePiece);
    }

    setSixCounter((previous) => ({
      ...previous,
      [color]: 0,
    }));

    setConnectionError("Three 6s in a row: one piece returns to B field.");
    goToNextTurnLocally();
  };

  useEffect(() => {
    let cancelled = false;

    const applyBackendGame = (backendGame: any) => {
      if (!canUseBackendGame(backendGame)) {
        console.warn(
          "Backend game format does not match frontend board format yet.",
          backendGame
        );
        return;
      }

      setBackendSnapshot(backendGame);
      setConnectionError(null);
    };

    subscribeToGameUpdates((updatedGame) => {
      if (cancelled) return;
      applyBackendGame(updatedGame);
    });

    const initBackendGame = async () => {
      try {
        setIsCreatingBackendGame(true);

        if (backendGameId) {
          const loadedGame = await getGame(backendGameId);
          applyBackendGame(loadedGame);
          joinGameRoom(backendGameId);
          return;
        }

        const createdGame = await createGame(Number(selectedLevel));
        const createdGameId =
          createdGame?.gameId || (createdGame as any)?.id || "";

        if (!createdGameId) {
          throw new Error("Backend did not return a game id.");
        }

        localStorage.setItem("game-id", createdGameId);

        setBackendGameId(createdGameId);
        applyBackendGame(createdGame);
        joinGameRoom(createdGameId);
      } catch (error) {
        console.warn("Backend game initialization failed:", error);
        setConnectionError(null);
      } finally {
        if (!cancelled) {
          setIsCreatingBackendGame(false);
        }
      }
    };

    initBackendGame();

    return () => {
      cancelled = true;
      removeGameSocketListeners();
    };
  }, [backendGameId, selectedLevel]);

  const rollDiceLocally = () => {
    playGameSound("roll");

    const rollingPlayer = game.players[game.currentPlayerIndex];
    const dice = Math.floor(Math.random() * 6) + 1;

    setLastRolledPlayer(rollingPlayer.color);
    setHasRolledThisTurn(true);

    setGame((previousGame) => ({
      ...previousGame,
      diceValue: dice,
    }));

    const nextSixCount =
      dice === 6 ? sixCounter[rollingPlayer.color] + 1 : 0;

    setSixCounter((previous) => ({
      ...previous,
      [rollingPlayer.color]: nextSixCount,
    }));

    if (dice === 6 && nextSixCount >= 3) {
      window.setTimeout(() => {
        applyThirdSixRule(rollingPlayer.color);
      }, 300);
    }
  };

  const handleRoll = async () => {
    if (isRolling) return;

    if (!backendGameId) {
      rollDiceLocally();
      return;
    }

    try {
      setIsRolling(true);
      setConnectionError(null);

      const updatedGame = await rollDice(backendGameId);

      playGameSound("roll");
      setHasRolledThisTurn(true);

      if (canUseBackendGame(updatedGame)) {
        setBackendSnapshot(updatedGame);

        setGame((previousGame) => ({
          ...previousGame,
          diceValue: updatedGame.lastDiceValue,
        }));
      } else {
        rollDiceLocally();
      }
    } catch (error) {
      console.warn("Backend roll endpoint not ready, using local fallback:", error);
      rollDiceLocally();
    } finally {
      setIsRolling(false);
    }
  };

  const showInvalidMove = (pieceKey: string, message: string) => {
    playGameSound("error");
    setInvalidPieceKey(pieceKey);
    setConnectionError(message);

    window.setTimeout(() => {
      setInvalidPieceKey(null);
    }, 350);
  };

  const movePieceLocally = (pieceId: number, color: Color) => {
    const diceValue = game.diceValue;

    if (typeof diceValue !== "number") {
      return;
    }

    const pieceKey = getPieceKey(color, pieceId);
    const oldPosition = piecePositions[pieceKey] ?? -1;

    if (
      oldPosition === FINISHED_POSITION ||
      oldPosition >= boardPaths[color].length - 1
    ) {
      setSelectedPieceKey(null);
      setConnectionError("This piece is already in the destination box.");
      return;
    }

    if (oldPosition === -1 && diceValue !== 6) {
      showInvalidMove(pieceKey, "You need a 6 to move a piece out of B field.");
      return;
    }

    const nextPosition = oldPosition === -1 ? 0 : oldPosition + diceValue;

    if (nextPosition > boardPaths[color].length - 1) {
      showInvalidMove(
        pieceKey,
        "Exact number is required to enter the destination box."
      );
      return;
    }

    const reachesDestination = nextPosition === boardPaths[color].length - 1;
    const finalPosition = reachesDestination ? FINISHED_POSITION : nextPosition;
    const targetCell = reachesDestination
      ? "7-7"
      : boardPaths[color][nextPosition];

    if (
      !reachesDestination &&
      hasBlockingBarrierBetween(color, oldPosition, nextPosition)
    ) {
      showInvalidMove(pieceKey, "Move blocked by a barrier.");
      return;
    }

    const piecesOnTarget = reachesDestination
      ? []
      : getPiecesOnRouteCell(targetCell).filter((piece) => {
          return !(piece.color === color && piece.pieceId === pieceId);
        });

    const ownPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color === color
    );

    const opponentPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color !== color
    );

    if (!reachesDestination && ownPiecesOnTarget.length > 0) {
      showInvalidMove(
        pieceKey,
        "This field is already occupied by your own piece."
      );
      return;
    }

    if (
      !reachesDestination &&
      opponentPiecesOnTarget.length > 0 &&
      isSafeCell(targetCell)
    ) {
      showInvalidMove(pieceKey, "Opponent is protected on a safe space.");
      return;
    }

    if (!reachesDestination && opponentPiecesOnTarget.length > 1) {
      showInvalidMove(pieceKey, "This field is already blocked.");
      return;
    }

    const capturedPiece =
      !reachesDestination && opponentPiecesOnTarget.length === 1
        ? opponentPiecesOnTarget[0]
        : null;

    const captured = Boolean(capturedPiece);

    setPiecePositions((previousPositions) => {
      const nextPositions = {
        ...previousPositions,
        [pieceKey]: finalPosition,
      };

      if (capturedPiece) {
        nextPositions[getPieceKey(capturedPiece.color, capturedPiece.pieceId)] =
          -1;
      }

      return nextPositions;
    });

    playGameSound("move");

    if (oldPosition === -1) {
      resetRestrictedMovementForColor(color);
    } else {
      markRestrictedPieceAsMoved(color, pieceId);
    }

    if (capturedPiece) {
      updatePlayerScore(color, 50, 0);
      playCaptureAnimation(
        getPieceKey(capturedPiece.color, capturedPiece.pieceId),
        capturedPiece.color,
        color
      );
    }

    if (reachesDestination) {
      updatePlayerScore(color, 30, 0);
      playGoalAnimation(pieceKey, color);
    }

    const shouldGetExtraTurn = diceValue === 6 && !reachesDestination;

    if (captured || shouldGetExtraTurn) {
      stayOnCurrentTurnLocally();
    } else {
      setSixCounter((previous) => ({
        ...previous,
        [color]: 0,
      }));

      goToNextTurnLocally();
    }
  };

  const handlePieceClick = async (pieceId: number, color: Color) => {
    const pieceKey = getPieceKey(color, pieceId);

    if (isMoving) return;

    const clickedPiece = allPieces.find(
      (piece) => piece.color === color && piece.pieceId === pieceId
    );

    const hasDiceValue = backendSnapshot
      ? typeof backendSnapshot.lastDiceValue === "number"
      : hasRolledThisTurn;

    const isCurrentPlayerPiece = backendSnapshot
      ? clickedPiece?.playerName === backendSnapshot.currentPlayerName
      : color === currentPlayer.color;

    if (!isCurrentPlayerPiece || !hasDiceValue) {
      showInvalidMove(pieceKey, "This is not a valid piece right now.");
      return;
    }

    if (backendSnapshot && clickedPiece) {
      const backendBlockReason = getBackendMoveBlockReason(clickedPiece);

      if (backendBlockReason) {
        showInvalidMove(pieceKey, backendBlockReason);
        return;
      }
    }

    if (!backendSnapshot) {
      const blockReason = getMoveBlockReason(color, pieceId);

      if (blockReason) {
        showInvalidMove(pieceKey, blockReason);
        return;
      }
    }

    if (!backendGameId) {
      movePieceLocally(pieceId, color);
      return;
    }

    try {
      setIsMoving(true);
      setSelectedPieceKey(pieceKey);
      setConnectionError(null);

      const diceValue = backendSnapshot?.lastDiceValue ?? game.diceValue;

      if (typeof diceValue !== "number") {
        showInvalidMove(pieceKey, "Roll the dice first.");
        return;
      }

      const updatedGame = await movePiece(backendGameId, {
        currentPlayerTurn:
          backendSnapshot?.currentPlayerName ?? players[currentPlayer.color].name,
        diceValue,
        pieceId,
      });

      if (!updatedGame.valid) {
        showInvalidMove(pieceKey, updatedGame.reason || "Invalid move.");
        return;
      }

      if (updatedGame.snapshot) {
        setBackendSnapshot(updatedGame.snapshot);

        setGame((previousGame) => ({
          ...previousGame,
          diceValue: updatedGame.snapshot?.lastDiceValue ?? null,
        }));
      } else {
        const refreshedGame = await getGame(backendGameId);
        setBackendSnapshot(refreshedGame);

        setGame((previousGame) => ({
          ...previousGame,
          diceValue: refreshedGame.lastDiceValue ?? null,
        }));
      }

      setHasRolledThisTurn(false);
      playGameSound("move");
    } catch (error) {
      console.warn("Backend move failed:", error);

      const message =
        error instanceof Error ? error.message : "Move failed. Please try again.";

      showInvalidMove(pieceKey, message);
    } finally {
      setIsMoving(false);
      setSelectedPieceKey(null);
    }
  };

  const handleNextTurn = async () => {
    if (backendGameId && backendSnapshot) {
      try {
        setConnectionError(null);
        setSelectedPieceKey(null);

        const snapshot = await skipMove(backendGameId);

        setBackendSnapshot(snapshot);
        setHasRolledThisTurn(false);
        setLastRolledPlayer(null);

        setGame((previousGame) => ({
          ...previousGame,
          diceValue: null,
        }));

        playGameSound("move");
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Next turn failed.";

        setConnectionError(message);
        playGameSound("error");
      }

      return;
    }

    setSixCounter((previous) => ({
      ...previous,
      [currentPlayer.color]: 0,
    }));

    goToNextTurnLocally();
  };

  const arrows: Record<string, { symbol: string; color: Color }> = {
    "1-6": { symbol: "\u2193", color: "red" },
    "6-13": { symbol: "\u2190", color: "blue" },
    "8-1": { symbol: "\u2192", color: "green" },
    "13-8": { symbol: "\u2191", color: "yellow" },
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
      <aside className="score-panel">
        <div className="score-panel-title">
          <h3>Score Board</h3>
          <span>Points</span>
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
          <h2>Game Board</h2>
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

        <DiceDisplay
          diceValue={displayDiceValue}
          currentPlayerName={displayCurrentPlayerName}
          hasRolledThisTurn={displayHasRolledThisTurn}
          isRolling={isRolling}
          backendReady={!isCreatingBackendGame && Boolean(backendSnapshot)}
          onRoll={handleRoll}
          onNextTurn={handleNextTurn}
        />
      </aside>
    </div>
  );
}
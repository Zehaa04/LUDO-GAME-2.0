import { useEffect, useMemo, useState } from "react";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { createNewGame, type GameSettings } from "../game/ludoRules";

import DiceDisplay from "./DiceDisplay";
import TurnIndicator from "./TurnIndicator";

import { createGame, getGame, rollDice, movePiece } from "../services/gameApi";
import {
  joinGameRoom,
  removeGameSocketListeners,
  subscribeToGameUpdates,
} from "../services/gameSocket";

import { playGameSound } from "../services/soundEffects";

type Color = "red" | "green" | "yellow" | "blue";

type PieceOnBoard = {
  color: Color;
  pieceId: number;
};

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
  const clickable = isMovable && pieceId !== undefined && onClick;

  return (
    <div
      className={`ludo-token ${color} ${isMovable ? "playable" : ""} ${
        isSelected ? "selected" : ""
      } ${isInvalid ? "invalid" : ""} ${isGoalAnimation ? "goal-animation" : ""} ${isCapturedAnimation ? "captured-animation" : ""}`}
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

function canUseBackendGame(value: any) {
  return (
    value &&
    Array.isArray(value.players) &&
    typeof value.currentPlayerIndex === "number" &&
    value.settings
  );
}

export default function LudoBoard() {
  const [game, setGame] = useState(() =>
    createNewGame(getPlayerCount(), getSavedSettings())
  );

  const [piecePositions, setPiecePositions] = useState<Record<string, number>>(
    () => createInitialPiecePositions()
  );

  const [backendGameId, setBackendGameId] = useState(
    () =>
      localStorage.getItem("joined-room") ||
      localStorage.getItem("game-id") ||
      ""
  );

  const [lastRolledPlayer, setLastRolledPlayer] = useState<Color | null>(null);
  const [hasRolledThisTurn, setHasRolledThisTurn] = useState(false);
  const [isRolling, setIsRolling] = useState(false);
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

  const activeColors = new Set<Color>(
    game.players.map((player) => player.color)
  );

  const allPieces: PieceOnBoard[] = useMemo(
    () =>
      (Object.keys(players) as Color[]).flatMap((color) =>
        [0, 1, 2, 3].map((pieceId) => ({
          color,
          pieceId,
        }))
      ),
    []
  );

  const isInactiveColor = (color: Color) => !activeColors.has(color);

  const getCellForPiece = (color: Color, pieceId: number) => {
    const pieceKey = getPieceKey(color, pieceId);
    const position = piecePositions[pieceKey] ?? -1;

    if (position === -1) {
      return homeCells[color][pieceId];
    }

    if (position >= boardPaths[color].length - 1) {
      return "7-7";
    }

    return boardPaths[color][position] ?? "7-7";
  };

  const getPiecesForCell = (cellKey: string) => {
    return allPieces.filter(({ color, pieceId }) => {
      return getCellForPiece(color, pieceId) === cellKey;
    });
  };

  const getPiecesOnRouteCell = (cellKey: string) => {
    return allPieces.filter(({ color, pieceId }) => {
      const pieceKey = getPieceKey(color, pieceId);
      const position = piecePositions[pieceKey] ?? -1;

      return position !== -1 && getCellForPiece(color, pieceId) === cellKey;
    });
  };

  const isSafeCell = (cellKey: string) => {
    if (game.settings.noSafeSpaces) return false;
    return safeSpaces.has(cellKey);
  };

  const isDestinationPosition = (color: Color, position: number) => {
    return position >= boardPaths[color].length - 1;
  };

  const isPieceFinished = (color: Color, pieceId: number) => {
    const pieceKey = getPieceKey(color, pieceId);
    const position = piecePositions[pieceKey] ?? -1;

    return position >= boardPaths[color].length - 1;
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

    for (let position = fromPosition + 1; position <= toPosition; position += 1) {
      const cellKey = boardPaths[color][position];

      if (doesBarrierBlock(cellKey, color)) {
        return true;
      }
    }

    return false;
  };

  const canMovePieceLocal = (color: Color, pieceId: number) => {
    if (!hasRolledThisTurn) return false;
    if (color !== currentPlayer.color) return false;
    if (typeof game.diceValue !== "number") return false;
    if (isPieceFinished(color, pieceId)) return false;
    if (isRestrictedPieceBlocked(color, pieceId)) return false;

    const pieceKey = getPieceKey(color, pieceId);
    const currentPosition = piecePositions[pieceKey] ?? -1;

    if (currentPosition === -1) {
      return game.diceValue === 6;
    }

    const nextPosition = currentPosition + game.diceValue;

    if (nextPosition > boardPaths[color].length - 1) {
      return false;
    }

    if (hasBlockingBarrierBetween(color, currentPosition, nextPosition)) {
      return false;
    }

    const targetCell = boardPaths[color][nextPosition];
    if (targetCell === "7-7") {
      setPiecePositions((previousPositions) => ({
        ...previousPositions,
        [pieceKey]: nextPosition,
      }));

      updatePlayerScore(color, 30, 0);

      if (typeof playGoalAnimation === "function") {
        playGoalAnimation(pieceKey, color);
      }

      setSixCounter((previous) => ({
        ...previous,
        [color]: 0,
      }));

      goToNextTurnLocally();
      return;
    }

    const piecesOnTarget = getPiecesOnRouteCell(targetCell);
    const ownPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color === color
    );

    if (!game.settings.friendlyFire && ownPiecesOnTarget.length >= 2) {
      return false;
    }

    if (piecesOnTarget.length >= 2 && !game.settings.friendlyFire) {
      return false;
    }

    return true;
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
      return position > -1 && !isDestinationPosition(color, position);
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
          "Backend game format does not match frontend board format yet."
        );
        return;
      }

      setGame(backendGame);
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
        const createdGameId = createdGame?.id;

        if (!createdGameId) {
          throw new Error("Backend did not return a game id.");
        }

        localStorage.setItem("joined-room", createdGameId);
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

      const rollingPlayer = game.players[game.currentPlayerIndex];
      const updatedGame = await rollDice(backendGameId);

      setLastRolledPlayer(rollingPlayer.color);
      setHasRolledThisTurn(true);

      if (canUseBackendGame(updatedGame)) {
        setGame(updatedGame);
      } else if (typeof updatedGame?.diceValue === "number") {
        setGame((previousGame) => ({
          ...previousGame,
          diceValue: updatedGame.diceValue,
        }));
      }
    } catch (error) {
      console.warn("Backend roll endpoint not ready, using local fallback:", error);
      rollDiceLocally();
    } finally {
      setIsRolling(false);
    }
  };

  const movePieceLocally = (pieceId: number, color: Color) => {
    playGameSound("move");
    const diceValue = game.diceValue;

    if (typeof diceValue !== "number") {
      return;
    }

    const pieceKey = getPieceKey(color, pieceId);
    const oldPosition = piecePositions[pieceKey] ?? -1;

    if (oldPosition >= boardPaths[color].length - 1) {
      setSelectedPieceKey(null);
      setConnectionError("This piece is already in the destination box.");
      return;
    }

    if (oldPosition === -1 && diceValue !== 6) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("You need a 6 to move a piece out of B field.");
      return;
    }

    const nextPosition = oldPosition === -1 ? 0 : oldPosition + diceValue;

    if (nextPosition > boardPaths[color].length - 1) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("Exact number is required to enter the destination box.");
      return;
    }

    if (hasBlockingBarrierBetween(color, oldPosition, nextPosition)) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("Move blocked by a barrier.");
      return;
    }

    const targetCell = boardPaths[color][nextPosition];
    if (targetCell === "7-7") {
      setPiecePositions((previousPositions) => ({
        ...previousPositions,
        [pieceKey]: nextPosition,
      }));

      updatePlayerScore(color, 30, 0);

      if (typeof playGoalAnimation === "function") {
        playGoalAnimation(pieceKey, color);
      }

      setSixCounter((previous) => ({
        ...previous,
        [color]: 0,
      }));

      goToNextTurnLocally();
      return;
    }

    const piecesOnTarget = getPiecesOnRouteCell(targetCell);
    const ownPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color === color
    );
    const opponentPiecesOnTarget = piecesOnTarget.filter(
      (piece) => piece.color !== color
    );

    if (!game.settings.friendlyFire && ownPiecesOnTarget.length >= 2) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("No more than 2 of your pieces can stand on one tile.");
      return;
    }

    if (opponentPiecesOnTarget.length > 0 && isSafeCell(targetCell)) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("Opponent is protected on a safe space.");
      return;
    }

    if (piecesOnTarget.length >= 2 && !game.settings.friendlyFire) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("This tile already has 2 pieces.");
      return;
    }

    const capturedOpponentPiece =
      opponentPiecesOnTarget.length > 0 && !isSafeCell(targetCell)
        ? opponentPiecesOnTarget[0]
        : null;

    const capturedOwnPiece =
      game.settings.friendlyFire && ownPiecesOnTarget.length > 0
        ? ownPiecesOnTarget[0]
        : null;

    const capturedPiece = capturedOpponentPiece ?? capturedOwnPiece;
    const captured = Boolean(capturedPiece);

    setPiecePositions((previousPositions) => {
      const nextPositions = {
        ...previousPositions,
        [pieceKey]: nextPosition,
      };

      if (capturedPiece) {
        nextPositions[getPieceKey(capturedPiece.color, capturedPiece.pieceId)] =
          -1;
      }

      return nextPositions;
    });

    if (capturedPiece) {
      playGameSound("capture");
      playCaptureAnimation(
        getPieceKey(capturedPiece.color, capturedPiece.pieceId),
        capturedPiece.color,
        color
      );
    }

    if (oldPosition === -1) {
      resetRestrictedMovementForColor(color);
    } else {
      markRestrictedPieceAsMoved(color, pieceId);
    }

    if (captured) {
      updatePlayerScore(color, 50, 0);
    }

    if (isDestinationPosition(color, nextPosition)) {
      updatePlayerScore(color, 30, 0);
      playGameSound("goal");
      playGoalAnimation(pieceKey, color);
    }

    const shouldGetExtraTurn =
      diceValue === 6 && !isDestinationPosition(color, nextPosition);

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
    const isCurrentPlayerPiece = color === currentPlayer.color;

    if (!isCurrentPlayerPiece || !hasRolledThisTurn) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      return;
    }

    if (!canMovePieceLocal(color, pieceId)) {
      playGameSound("error");
      setInvalidPieceKey(pieceKey);
      window.setTimeout(() => setInvalidPieceKey(null), 350);
      setConnectionError("This piece cannot move according to the current rules.");
      return;
    }

    setSelectedPieceKey(pieceKey);

    if (!backendGameId) {
      movePieceLocally(pieceId, color);
      return;
    }

    try {
      setConnectionError(null);

      const updatedGame = await movePiece(backendGameId, pieceId);

      if (canUseBackendGame(updatedGame)) {
        setGame(updatedGame);
      }

      movePieceLocally(pieceId, color);
    } catch (error) {
      console.warn("Backend move endpoint not ready, using local fallback:", error);
      movePieceLocally(pieceId, color);
    }
  };

  const handleNextTurn = () => {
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

        {piecesOnCell.length > 0 && (
          <div className="token-stack">
            {piecesOnCell.map((piece) => {
              const pieceKey = getPieceKey(piece.color, piece.pieceId);

              return (
                <Token
                  key={pieceKey}
                  color={piece.color}
                  pieceId={piece.pieceId}
                  isMovable={canMovePieceLocal(piece.color, piece.pieceId)}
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
        <div className="board-stack">
          <TurnIndicator
            currentPlayerName={players[currentPlayer.color].name}
            currentPlayerColor={currentPlayer.color}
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
          diceValue={game.diceValue}
          currentPlayerName={players[currentPlayer.color].name}
          hasRolledThisTurn={hasRolledThisTurn}
          isRolling={isRolling}
          backendReady={!isCreatingBackendGame}
          onRoll={handleRoll}
          onNextTurn={handleNextTurn}
        />
      </aside>
    </div>
  );
}










import { useEffect, useMemo, useRef, useState } from "react";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { getLevelSettings } from "../game/ludoRules";

import {
  createGame,
  getGame,
  rollDice,
  movePiece,
  skipMove,
} from "../services/gameApi";

import {
  joinGameRoom,
  leaveGameRoom,
  subscribeToGameErrors,
  subscribeToGameEvents,
  subscribeToGameUpdates,
  removeGameSocketListeners,
} from "../services/gameSocket";

import { playGameSound } from "../services/soundEffects";
import type { Color, GameSnapshot } from "../types/gameSnapshot";
import { getDisplayNameForColor } from "../utils/displayName";
import { backendTileToCell } from "../utils/backendTileToCell";

type PieceOnBoard = {
  color: Color;
  pieceId: number;
  tileId?: string;
  playerName?: string;
  isFinished?: boolean;
  isShielded?: boolean;
};

const DEFAULT_PLAYER_NAMES = ["Fox", "Turtle", "Rabbit", "Owl"];

const defaultPlayerNamesByColor: Record<Color, string> = {
  red: "Fox",
  blue: "Owl",
  green: "Turtle",
  yellow: "Rabbit",
};

const colorByPlayerName: Record<string, Color> = {
  fox: "red",
  owl: "blue",
  turtle: "green",
  rabbit: "yellow",
};

const playerAvatarsByColor: Record<Color, string> = {
  red: foxAvatar,
  blue: owlAvatar,
  green: turtleAvatar,
  yellow: rabbitAvatar,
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

const homePathCells: Record<Color, string[]> = {
  red: ["1-7", "2-7", "3-7", "4-7", "5-7", "6-7"],
  blue: ["7-13", "7-12", "7-11", "7-10", "7-9", "7-8"],
  green: ["7-1", "7-2", "7-3", "7-4", "7-5", "7-6"],
  yellow: ["13-7", "12-7", "11-7", "10-7", "9-7", "8-7"],
};

const arrows: Record<string, { symbol: string; color: Color }> = {
  "1-6": { symbol: "↓", color: "red" },
  "6-13": { symbol: "←", color: "blue" },
  "8-1": { symbol: "→", color: "green" },
  "13-8": { symbol: "↑", color: "yellow" },
};

/*
  Safe stars are visually shifted by -1 index in the frontend.

  Old visual positions:
  "1-8", "6-1", "8-13", "13-6"

  New visual positions:
  "2-8", "6-2", "8-12", "12-6"
*/
const yellowSafeSpaces = new Set<string>([
  "2-8",
  "6-2",
  "8-12",
  "12-6",
]);

const startSafeSpaces = new Set<string>(Object.keys(arrows));

const safeSpaces = new Set<string>([
  ...Array.from(yellowSafeSpaces),
  ...Array.from(startSafeSpaces),
]);


const playerColorsByIndex: Color[] = ["red", "green", "yellow", "blue"];



function getGameIdFromSnapshot(snapshot: any, fallbackGameId = "") {
  return String(snapshot?.gameId ?? snapshot?.id ?? fallbackGameId ?? "");
}

function getFallbackPlayerName(index: number) {
  return DEFAULT_PLAYER_NAMES[index] ?? `Player ${index + 1}`;
}

function getFallbackColor(index: number): Color {
  return playerColorsByIndex[index] ?? "red";
}

function getPlayerNameFromBackend(player: any, index: number) {
  // Extract the original name from backend data
  if (typeof player === "string") {
    return player.trim() || `Player ${index + 1}`;
  }
  
  return String(
    player?.name ??
      player?.playerName ??
      player?.id ??
      `Player ${index + 1}`
  );
}

function getPlayerName(player: any, index: number, color: Color) {
  // Custom name only allowed for first player (index 0)
  if (index === 0 && typeof player === "string") {
    const customName = player.trim();
    if (customName && !customName.toLowerCase().match(/^(fox|owl|turtle|rabbit)$/i)) {
      return customName; // Allow custom name for first player
    }
  }

  if (index === 0 && player?.name) {
    const customName = String(player.name).trim();
    if (customName && !customName.toLowerCase().match(/^(fox|owl|turtle|rabbit)$/i)) {
      return customName; // Allow custom name for first player
    }
  }

  // For all other players, use the default name that matches their color
  return defaultPlayerNamesByColor[color] || `Player ${index + 1}`;
}

function getPlayerColor(player: any, index: number): Color {
  // If backend provides explicit color, always use it
  if (player?.color !== undefined) {
    return normalizeColor(player.color);
  }

  // Fallback to index-based default colors
  return getFallbackColor(index);
}

function getFigureId(figure: any, index: number) {
  const id = Number(figure?.id ?? figure?.pieceId ?? figure?.figureId ?? index);
  return Number.isInteger(id) ? id : index;
}

function getFigureTileId(figure: any, color: Color, index: number) {
  const tileId =
    figure?.currentTileId ??
    figure?.tileId ??
    figure?.positionTileId ??
    figure?.fieldId ??
    figure?.cellKey ??
    figure?.position;

  if (tileId !== undefined && tileId !== null && String(tileId).trim() !== "") {
    return String(tileId);
  }

  return homeCells[color][index] ?? homeCells[color][0];
}

function createFallbackFigures(color: Color) {
  return homeCells[color].map((cellKey, index) => ({
    id: index,
    currentTileId: cellKey,
    state: "BASE",
    isShielded: false,
  }));
}

function unwrapSnapshotPayload(snapshot: GameSnapshot | any) {
  if (!snapshot || typeof snapshot !== "object") {
    return {};
  }

  const direct = snapshot.snapshot ?? snapshot.gameState ?? snapshot.game ?? snapshot.data ?? snapshot;
  if (!direct || typeof direct !== "object") {
    return snapshot;
  }

  return direct.snapshot ?? direct.gameState ?? direct.game ?? direct.data ?? direct;
}

function hasOwnValue(source: any, key: string) {
  return Boolean(source && Object.prototype.hasOwnProperty.call(source, key));
}

function getFirstExplicitValue(sources: Array<[any, string]>) {
  for (const [source, key] of sources) {
    if (hasOwnValue(source, key)) {
      return source[key];
    }
  }

  return undefined;
}

export function normalizeGameSnapshot(
  snapshot: GameSnapshot | any,
  fallbackGameId = ""
): GameSnapshot {
  const payload = snapshot ?? {};
  const rawSnapshot = unwrapSnapshotPayload(payload);
  const rawPlayers = Array.isArray(rawSnapshot.players)
    ? rawSnapshot.players
    : Array.isArray(payload.players)
      ? payload.players
      : DEFAULT_PLAYER_NAMES;

  // Only include players that are in the actual game — do NOT pad with placeholders
  // Real game data takes precedence over defaults
  const hasRealPlayerData = Array.isArray(rawSnapshot.players) && rawSnapshot.players.length > 0;

  // Deduplicate players by name to prevent multiple "Guest" or other duplicates
  const seenPlayerNames = new Set<string>();
  const deduplicatedPlayers = rawPlayers.slice(0, hasRealPlayerData ? rawPlayers.length : 4).filter((player: any) => {
    const isRealPlayerFromBackend = hasRealPlayerData;
    const playerName = isRealPlayerFromBackend 
      ? getPlayerNameFromBackend(player, 0)
      : (typeof player === "string" ? player : player?.name);
    const normalizedName = String(playerName).trim().toLowerCase();
    
    if (seenPlayerNames.has(normalizedName)) {
      return false; // Skip duplicate
    }
    seenPlayerNames.add(normalizedName);
    return true;
  });

  let players = deduplicatedPlayers.map((player: any, index: number) => {
    // Get color first (from backend or fallback to index)
    const color = getPlayerColor(player, index);
    // For real players from backend, keep their actual names. Only use color-based names for fallback players.
    const isRealPlayerFromBackend = hasRealPlayerData && index < (Array.isArray(rawSnapshot.players) ? rawSnapshot.players.length : 0);
    const name = isRealPlayerFromBackend 
      ? getPlayerNameFromBackend(player, index)  // Keep backend name for real players
      : getPlayerName(player, index, color);     // Use color-based name for fallback players
    const rawFigures =
      player?.figures ??
      player?.pieces ??
      player?.pawns ??
      player?.tokens ??
      player?.figuren ??
      [];

    // Only create fallback figures if there's no real player data AND no figures provided
    const shouldCreateFallback = !hasRealPlayerData && (!Array.isArray(rawFigures) || rawFigures.length === 0);
    const sourceFigures = Array.isArray(rawFigures) && rawFigures.length > 0
      ? rawFigures
      : shouldCreateFallback
        ? createFallbackFigures(color)
        : [];

    const figures = sourceFigures.slice(0, 4).map((figure: any, figureIndex: number) => ({
      ...figure,
      id: getFigureId(figure, figureIndex),
      currentTileId: getFigureTileId(figure, color, figureIndex),
      state: figure?.state ?? figure?.status ?? "BASE",
      isShielded: Boolean(figure?.isShielded),
    }));

    return {
      ...(typeof player === "object" && player !== null ? player : {}),
      name,
      color,
      isAI: Boolean(player?.isAI),
      figures,
    };
  });

  // Do NOT pad to 4 players if we have real game data
  // Inactive player slots will be rendered as grayed-out in the UI
  if (!hasRealPlayerData) {
    while (players.length < 4) {
      const index = players.length;
      const color = getFallbackColor(index);
      players.push({
        name: defaultPlayerNamesByColor[color],
        color,
        isAI: false,
        figures: createFallbackFigures(color),
      });
    }
  }

  const currentPlayerName = String(
    rawSnapshot.currentPlayerName ??
      rawSnapshot.currentTurn ??
      rawSnapshot.currentPlayer?.name ??
      payload.currentPlayerName ??
      payload.currentTurn ??
      payload.currentPlayer?.name ??
      players[0]?.name ??
      DEFAULT_PLAYER_NAMES[0]
  );

  const rawDiceValue = getFirstExplicitValue([
    [rawSnapshot, "lastDiceValue"],
    [rawSnapshot, "diceValue"],
    [payload, "lastDiceValue"],
    [payload, "diceValue"],
  ]);
  const lastDiceValue =
    rawDiceValue === null || rawDiceValue === undefined || rawDiceValue === ""
      ? null
      : Number(rawDiceValue);

  const normalizedDiceValue =
    Number.isInteger(lastDiceValue) && lastDiceValue >= 1 && lastDiceValue <= 6
      ? lastDiceValue
      : null;

  const gameId = getGameIdFromSnapshot(rawSnapshot, fallbackGameId || getGameIdFromSnapshot(payload, ""));
  const rolledDiceValue = hasOwnValue(payload, "diceValue") ? Number(payload.diceValue) : payload.rolledDiceValue;
  const validMovePieceIds = getFirstExplicitValue([
    [rawSnapshot, "validMovePieceIds"],
    [payload, "validMovePieceIds"],
  ]);

  return {
    ...rawSnapshot,
    ...payload,
    gameId,
    id: gameId,
    players,
    currentPlayerName,
    currentTurn: currentPlayerName,
    lastDiceValue: normalizedDiceValue,
    rolledDiceValue:
      rolledDiceValue === undefined || Number.isNaN(Number(rolledDiceValue))
        ? undefined
        : Number(rolledDiceValue),
    validMovePieceIds: Array.isArray(validMovePieceIds)
      ? validMovePieceIds.map(Number).filter((id) => Number.isInteger(id))
      : undefined,
    isGameOver: Boolean(
      rawSnapshot.isGameOver ??
        rawSnapshot.gameOver ??
        payload.isGameOver ??
        payload.gameOver ??
        (payload.status === "FINISHED" || rawSnapshot.status === "FINISHED")
    ),
    winnerId: rawSnapshot.winnerId ?? payload.winnerId ?? null,
    scores: Array.isArray(rawSnapshot.scores) ? rawSnapshot.scores : [],
  } as GameSnapshot;
}

function areGameSnapshotsEqual(
  current: GameSnapshot | null,
  next: GameSnapshot
): boolean {
  if (!current) return false;
  if (current.gameId !== next.gameId) return false;
  if (current.currentPlayerName !== next.currentPlayerName) return false;
  if (current.lastDiceValue !== next.lastDiceValue) return false;
  if ((current.rolledDiceValue ?? null) !== (next.rolledDiceValue ?? null)) return false;
  if (current.isGameOver !== next.isGameOver) return false;
  if (current.winnerId !== next.winnerId) return false;
  if ((current.validMovePieceIds?.join(",") ?? "") !== (next.validMovePieceIds?.join(",") ?? "")) return false;
  if (current.players.length !== next.players.length) return false;

  for (let i = 0; i < current.players.length; i += 1) {
    const currentPlayer = current.players[i];
    const nextPlayer = next.players[i];

    if (currentPlayer.name !== nextPlayer.name) return false;
    if (currentPlayer.color !== nextPlayer.color) return false;
    if (currentPlayer.isAI !== nextPlayer.isAI) return false;
    if ((currentPlayer.figures?.length ?? 0) !== (nextPlayer.figures?.length ?? 0)) return false;

    for (let j = 0; j < (currentPlayer.figures?.length ?? 0); j += 1) {
      const currentFigure = currentPlayer.figures[j];
      const nextFigure = nextPlayer.figures[j];
      if (currentFigure?.id !== nextFigure?.id) return false;
      if (currentFigure?.currentTileId !== nextFigure?.currentTileId) return false;
      if (currentFigure?.state !== nextFigure?.state) return false;
    }
  }

  return true;
}

function normalizeColor(value: unknown): Color {
  const normalized = String(value ?? "").toLowerCase();

  if (normalized.includes("red")) return "red";
  if (normalized.includes("blue")) return "blue";
  if (normalized.includes("green")) return "green";
  if (normalized.includes("yellow")) return "yellow";

  return "red";
}

function getSavedLevel() {
  return localStorage.getItem("ludo-level") || "0";
}

function getSelectedLevelNumber() {
  const level = Number(getSavedLevel());
  return [0, 1, 2, 3, 4].includes(level) ? level : 0;
}

function getPlayerNames() {
  // First try to get names from lobby settings (when started from lobby)
  try {
    const lobbyNames = localStorage.getItem("lobby-player-names");
    if (lobbyNames) {
      const parsed = JSON.parse(lobbyNames);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fall through to default
  }

  // Fallback to default names
  const storedCount = Number(localStorage.getItem("player-count"));
  const playerCount = [2, 3, 4].includes(storedCount) ? storedCount : 4;
  const names = DEFAULT_PLAYER_NAMES.slice(0, playerCount);
  const currentUser = localStorage.getItem("ludo-user");

  if (currentUser) {
    names[0] = currentUser;
  }

  return names;
}

function isBackendFinishedTile(tileId?: string) {
  if (!tileId) return false;

  const normalizedTileId = tileId.toUpperCase();

  return (
    normalizedTileId.includes("FINISH") ||
    normalizedTileId.includes("FINISHED") ||
    normalizedTileId.includes("GOAL") ||
    normalizedTileId.includes("DESTINATION") ||
    normalizedTileId.endsWith("_END")
  );
}

function isBaseCell(color: Color, cellKey: string) {
  return homeCells[color].includes(cellKey);
}

function isPieceInBase(piece: PieceOnBoard) {
  if (piece.tileId) {
    const upper = piece.tileId.toUpperCase();

    if (
      upper.includes("_BASE_") ||
      upper.includes("BASE") ||
      upper.includes("YARD")
    ) {
      return true;
    }
  }

  const cell = backendTileToCell(piece.tileId);
  return isBaseCell(piece.color, cell);
}

function Star() {
  return <span className="ludo-star">★</span>;
}

function DiceFace({ value }: { value?: number | null }) {
  const diceValue = value && value >= 1 && value <= 6 ? value : null;

  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };

  return (
    <span className="dice-face" aria-hidden="true">
      {Array.from({ length: 9 }, (_, index) => (
        <span
          key={index}
          className={`dice-pip ${
            diceValue && pipMap[diceValue].includes(index) ? "visible" : ""
          }`}
        />
      ))}
    </span>
  );
}

type TokenProps = {
  color: Color;
  pieceId?: number;
  isMovable?: boolean;
  isShielded?: boolean;
  onClick?: (pieceId: number, color: Color) => void;
};

function Token({
  color,
  pieceId,
  isMovable = false,
  isShielded = false,
  onClick,
}: TokenProps) {
  const clickable = isMovable && pieceId !== undefined && Boolean(onClick);

  return (
    <div
      className={`ludo-token ${color} ${isMovable ? "playable" : ""} ${
        isShielded ? "shielded" : ""
      }`}
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={`${defaultPlayerNamesByColor[color]} piece`}
      title={`${defaultPlayerNamesByColor[color]} piece`}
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

function getScore(snapshot: GameSnapshot | null, playerName: string) {
  const score = snapshot?.scores?.find(
    (entry) => entry.playerName === playerName
  );

  return {
    score: score?.score ?? 0,
    xp: score?.xp ?? 0,
  };
}


const coreColorNames: Record<Color, string> = {
  red: "Red",
  blue: "Blue",
  green: "Green",
  yellow: "Yellow",
};

const coreEntryPoints: Record<Color, number> = {
  blue: 0,
  red: 13,
  green: 26,
  yellow: 39,
};

const coreBranchPoints: Record<Color, number> = {
  blue: 50,
  red: 11,
  green: 24,
  yellow: 37,
};

function normalizeCoreTrackIndex(index: number) {
  return ((index % 52) + 52) % 52;
}

function getTrackIndexFromBackendTile(tileId?: string) {
  const match = String(tileId ?? "").match(/TRACK[_-]?(\d+)/i);
  return match ? normalizeCoreTrackIndex(Number(match[1])) : null;
}

function getColumnIndexFromBackendTile(tileId: string, color: Color) {
  const coreColor = coreColorNames[color];
  const match = tileId.match(new RegExp(`^${coreColor}_COLUMN[_-]?(\\d+)$`, "i"));
  return match ? Number(match[1]) : null;
}

function getCoreHomePathTile(color: Color, index: number) {
  const coreColor = coreColorNames[color];
  if (index >= 5) return `${coreColor}_FINISH`;
  return `${coreColor}_COLUMN_${index}`;
}

function normalizeBackendTileId(tileId?: string) {
  return String(tileId ?? "").trim().toUpperCase();
}

function computeBackendDestination(tileId: string | undefined, diceValue: number, color: Color) {
  const source = String(tileId ?? "").trim();
  const normalized = normalizeBackendTileId(source);

  if (!source || isBackendFinishedTile(source)) return null;

  if (normalized.includes("BASE")) {
    return `TRACK_${coreEntryPoints[color]}`;
  }

  const columnIndex = getColumnIndexFromBackendTile(source, color);
  if (columnIndex !== null) {
    const targetIndex = columnIndex + diceValue;
    if (targetIndex > 5) return null;
    return getCoreHomePathTile(color, targetIndex);
  }

  const trackIndex = getTrackIndexFromBackendTile(source);
  if (trackIndex === null) return null;

  let remaining = diceValue;
  let cursor = trackIndex;
  const branchIndex = coreBranchPoints[color];

  while (remaining > 0) {
    const nextTrackIndex = normalizeCoreTrackIndex(cursor + 1);

    if (cursor === branchIndex) {
      const targetHomeIndex = remaining - 1;
      if (targetHomeIndex > 5) return null;
      return getCoreHomePathTile(color, targetHomeIndex);
    }

    cursor = nextTrackIndex;
    remaining -= 1;

    if (remaining === 0 && cursor === branchIndex) {
      return `TRACK_${cursor}`;
    }
  }

  return `TRACK_${cursor}`;
}

function computeBackendIntermediatePath(tileId: string | undefined, diceValue: number, color: Color) {
  if (diceValue <= 1) return [];

  const source = String(tileId ?? "").trim();
  const normalized = normalizeBackendTileId(source);
  if (!source || normalized.includes("BASE") || isBackendFinishedTile(source)) return [];

  const path: string[] = [];
  let cursor = source;
  const branchIndex = coreBranchPoints[color];

  for (let step = 0; step < diceValue; step += 1) {
    const columnIndex = getColumnIndexFromBackendTile(cursor, color);
    const trackIndex = getTrackIndexFromBackendTile(cursor);

    if (columnIndex !== null) {
      if (columnIndex + 1 > 5) break;
      cursor = getCoreHomePathTile(color, columnIndex + 1);
    } else if (trackIndex !== null && trackIndex === branchIndex) {
      cursor = getCoreHomePathTile(color, 0);
    } else if (trackIndex !== null) {
      cursor = `TRACK_${normalizeCoreTrackIndex(trackIndex + 1)}`;
    } else {
      break;
    }

    path.push(cursor);
  }

  path.pop();
  return path;
}

function isBackendSafeTrack(tileId: string) {
  const trackIndex = getTrackIndexFromBackendTile(tileId);
  return trackIndex !== null && (trackIndex % 13 === 0 || trackIndex % 13 === 8);
}

function getPiecesOnBackendTile(allPieces: PieceOnBoard[], tileId: string, movingPiece?: PieceOnBoard) {
  const target = normalizeBackendTileId(tileId);
  return allPieces.filter((piece) => {
    if (movingPiece && piece.playerName === movingPiece.playerName && piece.pieceId === movingPiece.pieceId) {
      return false;
    }
    if (piece.isFinished) return false;
    return normalizeBackendTileId(piece.tileId) === target;
  });
}

function hasEnemyBarricadeOnTile(allPieces: PieceOnBoard[], tileId: string, movingColor: Color, movingPiece?: PieceOnBoard) {
  const occupants = getPiecesOnBackendTile(allPieces, tileId, movingPiece);
  if (occupants.length < 2) return false;
  return occupants.every((piece) => piece.color === occupants[0].color) && occupants[0].color !== movingColor;
}

function isMoveAllowedBySnapshot(
  piece: PieceOnBoard,
  diceValue: number | null | undefined,
  allPieces: PieceOnBoard[],
  level: number,
) {
  if (!diceValue || diceValue < 1 || diceValue > 6) return false;
  if (piece.isFinished) return false;

  const tileId = String(piece.tileId ?? "");
  if (normalizeBackendTileId(tileId).includes("BASE") && diceValue !== 6) {
    return false;
  }

  const destination = computeBackendDestination(tileId, diceValue, piece.color);
  if (!destination) return false;

  const noSafeSpaces = level >= 2;
  const friendlyFire = level >= 3;
  const barrierSafeOnly = friendlyFire && !noSafeSpaces;

  const intermediatePath = computeBackendIntermediatePath(tileId, diceValue, piece.color);
  for (const intermediateTile of intermediatePath) {
    if (barrierSafeOnly && !isBackendSafeTrack(intermediateTile)) continue;
    if (hasEnemyBarricadeOnTile(allPieces, intermediateTile, piece.color, piece)) {
      return false;
    }
  }

  const occupants = getPiecesOnBackendTile(allPieces, destination, piece);
  if (occupants.length === 0) return true;

  if (!barrierSafeOnly || isBackendSafeTrack(destination)) {
    if (hasEnemyBarricadeOnTile(allPieces, destination, piece.color, piece)) {
      return false;
    }
  }

  const ownOccupants = occupants.filter((occupant) => occupant.color === piece.color);
  if (ownOccupants.length >= 2) return false;

  const enemyOccupants = occupants.filter((occupant) => occupant.color !== piece.color);
  if (enemyOccupants.length === 0) return true;

  const exitingBase = normalizeBackendTileId(tileId).includes("BASE");
  const destinationIsSafe = isBackendSafeTrack(destination);

  if (destinationIsSafe && !noSafeSpaces && !exitingBase) {
    return occupants.length < 2;
  }

  return !enemyOccupants.some((occupant) => occupant.isShielded);
}

function LudoBoard() {
  const selectedLevelNumber = getSelectedLevelNumber();

  const [backendSnapshot, setBackendSnapshot] = useState<GameSnapshot | null>(
    null
  );

  const [backendGameId, setBackendGameId] = useState<string>(() => {
    return localStorage.getItem("game-id") || "";
  });

  const [connectionError, setConnectionError] = useState("");
  const [statusMessage, setStatusMessage] = useState("Loading game...");
  const [isBusy, setIsBusy] = useState(false);
  const [recentEvent, setRecentEvent] = useState<{ message: string; timestamp: number } | null>(null);

  // Refs used by realtime handlers and AI loop
  const backendSnapshotRef = useRef<GameSnapshot | null>(null);
  const eventTimeoutRef = useRef<number | null>(null);
  const autoSkipTimeoutRef = useRef<number | null>(null);

  // Determine if safe spaces should be inactive based on level settings
  const noSafeSpacesActive = useMemo(() => {
    const levelSettings = getLevelSettings(selectedLevelNumber);
    return levelSettings.noSafeSpaces;
  }, [selectedLevelNumber]);

  const currentPlayerIsAI = Boolean(
    backendSnapshot?.players?.find(
      (player) => player.name === backendSnapshot.currentPlayerName
    )?.isAI
  );

  const canRollDiceNow =
    Boolean(backendSnapshot) &&
    !backendSnapshot?.isGameOver &&
    backendSnapshot?.lastDiceValue === null &&
    !currentPlayerIsAI &&
    !isBusy;

  const displayPlayers = useMemo(() => {
    const result: Record<
      Color,
      {
        name: string;
        avatar: string;
        color: Color;
        isAI: boolean;
      }
    > = {
      red: {
        name: defaultPlayerNamesByColor.red,
        avatar: playerAvatarsByColor.red,
        color: "red",
        isAI: false,
      },
      blue: {
        name: defaultPlayerNamesByColor.blue,
        avatar: playerAvatarsByColor.blue,
        color: "blue",
        isAI: false,
      },
      green: {
        name: defaultPlayerNamesByColor.green,
        avatar: playerAvatarsByColor.green,
        color: "green",
        isAI: false,
      },
      yellow: {
        name: defaultPlayerNamesByColor.yellow,
        avatar: playerAvatarsByColor.yellow,
        color: "yellow",
        isAI: false,
      },
    };

    if (!backendSnapshot || !Array.isArray(backendSnapshot.players)) {
      // Provide display names for default players (respect Guest if present)
      const currentUser = localStorage.getItem("ludo-user") || "";
      Object.keys(result).forEach((k) => {
        const c = k as Color;
        // keep backing name as default animal, but expose displayName
        result[c] = {
          ...result[c],
          name: defaultPlayerNamesByColor[c],
          displayName: currentUser === "Guest" && c === "red" ? "Guest" : defaultPlayerNamesByColor[c],
        } as any;
      });

      return result;
    }

    backendSnapshot.players.forEach((player, idx) => {
      const color = normalizeColor(player.color);

      const backingName = player.name || defaultPlayerNamesByColor[color];

      result[color] = {
        name: backingName,
        displayName: getDisplayNameForColor(backingName, color),
        avatar: playerAvatarsByColor[color],
        color,
        isAI: Boolean(player.isAI),
      } as any;
    });

    return result;
  }, [backendSnapshot]);

  const activePlayerColors = useMemo<Set<Color>>(() => {
    if (!backendSnapshot || !Array.isArray(backendSnapshot.players)) {
      return new Set();
    }
    return new Set(
      backendSnapshot.players.map((p) => normalizeColor(p.color))
    );
  }, [backendSnapshot]);

  const allPieces = useMemo<PieceOnBoard[]>(() => {
    if (!backendSnapshot || !Array.isArray(backendSnapshot.players)) return [];

    return backendSnapshot.players.flatMap((player) => {
      const color = normalizeColor(player.color);
      const figures = Array.isArray(player.figures) ? player.figures : [];

      return figures.map((figure) => ({
        color,
        pieceId: figure.id,
        tileId: figure.currentTileId,
        playerName: player.name,
        isFinished:
          isBackendFinishedTile(figure.currentTileId) ||
          String(figure.state ?? "").toUpperCase().includes("FINISH"),
        isShielded: Boolean(figure.isShielded),
      }));
    });
  }, [backendSnapshot]);

  const backendValidMovePieceIds = useMemo<Set<number> | null>(() => {
    if (!Array.isArray(backendSnapshot?.validMovePieceIds)) {
      return null;
    }

    return new Set(
      backendSnapshot.validMovePieceIds
        .map(Number)
        .filter((id) => Number.isInteger(id))
    );
  }, [backendSnapshot?.validMovePieceIds?.join(",")]);

  const finishedPiecesByColor = useMemo<Record<Color, number>>(() => {
    const counts: Record<Color, number> = {
      red: 0,
      blue: 0,
      green: 0,
      yellow: 0,
    };

    allPieces.forEach((piece) => {
      if (piece.isFinished) {
        counts[piece.color] += 1;
      }
    });

    return counts;
  }, [allPieces]);

  const hasFinishedPieces =
    finishedPiecesByColor.red > 0 ||
    finishedPiecesByColor.blue > 0 ||
    finishedPiecesByColor.green > 0 ||
    finishedPiecesByColor.yellow > 0;

  const currentPlayer = useMemo(() => {
    if (!backendSnapshot) return null;

    const players = Array.isArray(backendSnapshot.players)
      ? backendSnapshot.players
      : [];

    if (players.length === 0) return null;

    // First, try to find by exact name match
    let player = players.find(
      (entry) => entry.name === backendSnapshot.currentPlayerName
    );

    // If not found by name, find by color (when backend might have updated color assignment)
    if (!player && backendSnapshot.currentPlayerName) {
      const currentColorHint = normalizeColor(backendSnapshot.currentPlayerName);
      player = players.find((entry) => normalizeColor(entry.color) === currentColorHint);
    }

    // Final fallback: use first player if we still haven't found anyone
    if (!player) {
      player = players[0];
    }

    if (!player) return null;

    return {
      name: player.name,
      color: normalizeColor(player.color),
      isAI: Boolean(player.isAI),
    };
  }, [backendSnapshot]);

  const shortStatusMessage = useMemo(() => {
    if (connectionError) return "Error";

    if (!backendSnapshot) {
      return statusMessage === "Loading game..." ? "Loading" : statusMessage;
    }

    if (backendSnapshot.isGameOver) return "Game over";

    if (
      statusMessage &&
      !["Loading game...", "Game loaded.", "New game created."].includes(statusMessage)
    ) {
      return statusMessage;
    }

    if (backendSnapshot.lastDiceValue === null) {
      return `${backendSnapshot.currentPlayerName}: roll`;
    }

    return `${backendSnapshot.currentPlayerName}: move`;
  }, [backendSnapshot, connectionError, statusMessage]);

  const getCellForPiece = (piece: PieceOnBoard) => {
    if (piece.isFinished) {
      return "7-7";
    }

    if (piece.tileId && /^\d{1,2}-\d{1,2}$/.test(piece.tileId)) {
      return piece.tileId;
    }

    return backendTileToCell(piece.tileId);
  };

  const getPiecesForCell = (cellKey: string) => {
    const piecesOnSameCell = allPieces.filter((piece) => {
      if (piece.isFinished) return false;
      return getCellForPiece(piece) === cellKey;
    });

    if (piecesOnSameCell.length <= 1) {
      return piecesOnSameCell;
    }

    const isHomeBaseCell = piecesOnSameCell.some((piece) =>
      isBaseCell(piece.color, cellKey)
    );

    if (isHomeBaseCell) {
      return piecesOnSameCell;
    }

    const currentPlayerPiece = piecesOnSameCell.find(
      (piece) => piece.playerName === backendSnapshot?.currentPlayerName
    );

    if (currentPlayerPiece) {
      return [currentPlayerPiece];
    }

    return [piecesOnSameCell[piecesOnSameCell.length - 1]];
  };

  const isSafePlaceBlocked = (cellKey: string) => {
    if (!safeSpaces.has(cellKey)) {
      return false;
    }

    return allPieces.some((piece) => {
      if (piece.isFinished) return false;
      return getCellForPiece(piece) === cellKey;
    });
  };

  const isPieceOnSafeCell = (piece: PieceOnBoard) => {
    if (noSafeSpacesActive) return false;
    if (piece.isShielded) return true;

    const cell = getCellForPiece(piece);
    return safeSpaces.has(cell);
  };

  const canMovePiece = (piece: PieceOnBoard) => {
    if (!backendSnapshot) return false;
    if (!currentPlayer) return false;
    if (backendSnapshot.isGameOver) return false;
    if (piece.playerName !== backendSnapshot.currentPlayerName) return false;

    if (backendValidMovePieceIds) {
      return backendValidMovePieceIds.has(piece.pieceId);
    }

    return isMoveAllowedBySnapshot(
      piece,
      backendSnapshot.lastDiceValue,
      allPieces,
      selectedLevelNumber,
    );
  };

  const hasMovablePiece = useMemo(() => {
    if (!backendSnapshot || backendSnapshot.lastDiceValue === null) return false;
    return allPieces.some(canMovePiece);
  }, [allPieces, backendSnapshot, backendValidMovePieceIds, currentPlayer, selectedLevelNumber]);

  const initializeGame = async () => {
    setIsBusy(true);
    setConnectionError("");

    try {
      const requestedGameId = new URLSearchParams(window.location.search).get("gameId");
      const savedGameId = requestedGameId || localStorage.getItem("game-id");

      const finishedGameId = localStorage.getItem("finished-game-id");
      if (finishedGameId && finishedGameId === savedGameId) {
        setBackendSnapshot({
          gameId: finishedGameId,
          isGameOver: true,
          winnerId: "Game Ended",
          players: [],
          currentPlayerName: "",
          lastDiceValue: null,
          consecutiveSixes: 0,
          scores: [],
        } as GameSnapshot);
        setBackendGameId(finishedGameId);
        setStatusMessage("The game is over.");
        return;
      }

      if (savedGameId) {
        try {
          const savedGame = await getGame(savedGameId);

          const normalizedSavedGame = normalizeGameSnapshot(savedGame, savedGameId);

          setBackendSnapshot(normalizedSavedGame);
          setBackendGameId(normalizedSavedGame.gameId);
          localStorage.setItem("game-id", normalizedSavedGame.gameId);
          setStatusMessage("Game loaded.");
          return;
        } catch {
          localStorage.removeItem("game-id");
        }
      }

      const createdGame = await createGame(
        selectedLevelNumber,
        getPlayerNames(),
        0
      );

      const normalizedCreatedGame = normalizeGameSnapshot(createdGame);
      const createdGameId = normalizedCreatedGame.gameId;

      localStorage.setItem("game-id", createdGameId);
      setBackendSnapshot(normalizedCreatedGame);
      setBackendGameId(createdGameId);
      setStatusMessage("New game created.");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Game initialization failed.";

      setConnectionError(message);
      setStatusMessage(message);
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    void initializeGame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep a ref mirror of backendSnapshot for realtime handler comparisons
  useEffect(() => {
    backendSnapshotRef.current = backendSnapshot;
  }, [backendSnapshot]);

  useEffect(() => {
    if (!backendGameId) return;
    const unsubscribeUpdates = subscribeToGameUpdates((game) => {
      if (game?.gameId || game?.id) {
        const normalizedGame = normalizeGameSnapshot(game, backendGameId);

        // Generate event message for AI moves and random events
        const currentPlayer = normalizedGame.players?.find(
          (p) => p.name === normalizedGame.currentPlayerName
        );
        if (currentPlayer?.isAI) {
          const eventMessages: string[] = [];
          const lastSnapshot = backendSnapshotRef.current;

          // AI roll event
          if (
            normalizedGame.lastDiceValue !== null &&
            normalizedGame.lastDiceValue !== lastSnapshot?.lastDiceValue
          ) {
            eventMessages.push(
              `${currentPlayer.name} rolled ${normalizedGame.lastDiceValue}`
            );
          }

          // Random event if present
          if (normalizedGame.lastRandomEvent) {
            const eventDesc =
              typeof normalizedGame.lastRandomEvent === "string"
                ? normalizedGame.lastRandomEvent
                : normalizedGame.lastRandomEvent?.description ||
                  "Random event occurred";
            eventMessages.push(eventDesc);
          }

          if (eventMessages.length > 0) {
            if (eventTimeoutRef.current) {
              window.clearTimeout(eventTimeoutRef.current);
            }
            setRecentEvent({
              message: eventMessages.join(" • "),
              timestamp: Date.now(),
            });
            eventTimeoutRef.current = window.setTimeout(() => {
              setRecentEvent(null);
              eventTimeoutRef.current = null;
            }, 3000);
          }
        }

        if (!areGameSnapshotsEqual(backendSnapshotRef.current, normalizedGame)) {
          setBackendSnapshot(normalizedGame);
        }
      }
    });

    joinGameRoom(
      backendGameId,
      localStorage.getItem("ludo-user") || "Player"
    );

    const unsubscribeEvents = subscribeToGameEvents((event) => {
      if (event?.message) {
        setStatusMessage(String(event.message));
      }
    });

    const unsubscribeErrors = subscribeToGameErrors((error) => {
      const message =
        error?.message || error?.error || "Realtime connection error.";

      setConnectionError(String(message));
    });

    return () => {
      unsubscribeUpdates();
      unsubscribeEvents();
      unsubscribeErrors();
      leaveGameRoom(backendGameId);
      removeGameSocketListeners();
      if (eventTimeoutRef.current) {
        window.clearTimeout(eventTimeoutRef.current);
      }
      if (autoSkipTimeoutRef.current) {
        window.clearTimeout(autoSkipTimeoutRef.current);
        autoSkipTimeoutRef.current = null;
      }
    };
  }, [backendGameId]);

  const handleRollDice = async () => {
    if (!backendSnapshot || !backendGameId || isBusy) return;

    if (backendSnapshot.isGameOver) {
      setStatusMessage("The game is already over.");
      return;
    }

    if (backendSnapshot.lastDiceValue !== null) {
      setStatusMessage(
        "You already rolled. Move a highlighted piece if one is available."
      );
      playGameSound("error");
      return;
    }

    setIsBusy(true);
    setConnectionError("");

    try {
      const rollingPlayerName = backendSnapshot.currentPlayerName;
      const snapshot = await rollDice(
        backendGameId,
        rollingPlayerName
      );

      const normalizedSnapshot = normalizeGameSnapshot(snapshot, backendGameId);

      setBackendSnapshot(normalizedSnapshot);

      const rolledDiceValue =
        normalizedSnapshot.rolledDiceValue ?? normalizedSnapshot.lastDiceValue;

      if (normalizedSnapshot.lastDiceValue === null) {
        if (
          rolledDiceValue &&
          normalizedSnapshot.currentPlayerName !== rollingPlayerName
        ) {
          setStatusMessage(
            `${rollingPlayerName} rolled ${rolledDiceValue} and has no valid moves. ${normalizedSnapshot.currentPlayerName}'s turn.`
          );
        } else {
          setStatusMessage(`${normalizedSnapshot.currentPlayerName}'s turn. Roll dice.`);
        }
      } else if (normalizedSnapshot.lastDiceValue === 6) {
        setStatusMessage(
          `${normalizedSnapshot.currentPlayerName} rolled 6. Move a piece, then you can roll again.`
        );
      } else {
        setStatusMessage(
          `${normalizedSnapshot.currentPlayerName} rolled ${
            normalizedSnapshot.lastDiceValue ?? ""
          }. Move a piece.`
        );
      }

      playGameSound("roll");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Roll dice failed.";

      setConnectionError(message);
      setStatusMessage(message);
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleMovePiece = async (pieceId: number) => {
    if (!backendSnapshot || !backendGameId || isBusy) return;

    if (backendSnapshot.lastDiceValue === null) {
      setStatusMessage("Roll the dice first.");
      return;
    }

    setIsBusy(true);
    setConnectionError("");

    try {
      const oldPlayerName = backendSnapshot.currentPlayerName;
      const oldDiceValue = backendSnapshot.lastDiceValue;

      const result = await movePiece(backendGameId, {
        currentPlayerTurn: backendSnapshot.currentPlayerName,
        diceValue: backendSnapshot.lastDiceValue,
        pieceId,
      });

      if (!result.valid) {
        setStatusMessage(result.reason || "Invalid move.");
        playGameSound("error");
        return;
      }

      let nextSnapshot: GameSnapshot;

      if (result.snapshot) {
        nextSnapshot = normalizeGameSnapshot(result.snapshot, backendGameId);
      } else {
        nextSnapshot = normalizeGameSnapshot(await getGame(backendGameId), backendGameId);
      }

      setBackendSnapshot(nextSnapshot);

      if (result.delta?.capturedFigure) {
        playGameSound("capture");
        setStatusMessage("Captured a piece!");
        return;
      }

      if (result.delta?.movedFigure?.toTileId?.includes("FINISH")) {
        playGameSound("goal");
        setStatusMessage("Piece reached the goal!");
        return;
      }

      playGameSound("move");

      if (
        oldDiceValue === 6 &&
        nextSnapshot.currentPlayerName === oldPlayerName &&
        nextSnapshot.lastDiceValue === null
      ) {
        setStatusMessage(`${oldPlayerName} rolled 6. Roll again.`);
      } else if (nextSnapshot.lastDiceValue === null) {
        setStatusMessage(`${nextSnapshot.currentPlayerName}'s turn. Roll dice.`);
      } else {
        setStatusMessage("Piece moved.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Move failed.";

      setConnectionError(message);
      setStatusMessage(message);
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleSkipMove = async (automatic = false) => {
    if (!backendSnapshot || !backendGameId || isBusy) return;

    setIsBusy(true);
    setConnectionError("");

    try {
      const snapshot = await skipMove(
        backendGameId,
        backendSnapshot.currentPlayerName
      );

      const normalizedSnapshot = normalizeGameSnapshot(snapshot, backendGameId);

      setBackendSnapshot(normalizedSnapshot);
      setStatusMessage(automatic ? `${normalizedSnapshot.currentPlayerName}'s turn. Roll dice.` : `${normalizedSnapshot.currentPlayerName}'s turn. Roll dice.`);
      playGameSound("move");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Cannot skip — a valid move exists. You must move a piece.";

      setConnectionError(message);
      setStatusMessage(message);
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (!backendSnapshot || !backendGameId || isBusy) return;
    if (backendSnapshot.isGameOver || backendSnapshot.lastDiceValue === null) return;
    if (hasMovablePiece) return;

    if (autoSkipTimeoutRef.current) {
      window.clearTimeout(autoSkipTimeoutRef.current);
    }

    setStatusMessage("No valid moves. Next turn starts in 3 seconds.");
    autoSkipTimeoutRef.current = window.setTimeout(() => {
      autoSkipTimeoutRef.current = null;
      void handleSkipMove(true);
    }, 3000);

    return () => {
      if (autoSkipTimeoutRef.current) {
        window.clearTimeout(autoSkipTimeoutRef.current);
        autoSkipTimeoutRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendGameId, backendSnapshot?.currentPlayerName, backendSnapshot?.lastDiceValue, hasMovablePiece, isBusy]);

  const handleNewGame = async () => {
    localStorage.removeItem("game-id");
    localStorage.removeItem("game-status");
    setBackendGameId("");
    setBackendSnapshot(null);
    await initializeGame();
  };

  const handleEndGame = () => {
    const finishedSnapshot = backendSnapshot
      ? {
          ...backendSnapshot,
          isGameOver: true,
          winnerId: backendSnapshot.winnerId || backendSnapshot.currentPlayerName || "Game Ended",
        }
      : {
          gameId: backendGameId,
          isGameOver: true,
          winnerId: "Game Ended",
          players: [],
          currentPlayerName: "",
          lastDiceValue: null,
          consecutiveSixes: 0,
          scores: [],
        };

    setBackendSnapshot(finishedSnapshot as GameSnapshot);
    localStorage.setItem("game-status", "finished");
    localStorage.setItem("finished-game-id", backendGameId || "");
    setStatusMessage("The game is over.");
  };


  const handleBackToLobby = () => {
    if (backendGameId) {
      leaveGameRoom(backendGameId);
    }

    localStorage.removeItem("game-id");
    localStorage.removeItem("joined-room");
    localStorage.removeItem("finished-game-id");
    localStorage.removeItem("game-status");
    window.location.assign("/lobby");
  };

  const cells = Array.from({ length: 225 }, (_, index) => {
    const row = Math.floor(index / 15);
    const col = index % 15;
    const key = `${row}-${col}`;

    let className = "cell";

    const topLeftBaseArea = row < 6 && col < 6;
    const topRightBaseArea = row < 6 && col > 8;
    const bottomLeftBaseArea = row > 8 && col < 6;
    const bottomRightBaseArea = row > 8 && col > 8;

    const topLeftHome = row >= 1 && row <= 4 && col >= 1 && col <= 4;
    const topRightHome = row >= 1 && row <= 4 && col >= 10 && col <= 13;
    const bottomLeftHome = row >= 10 && row <= 13 && col >= 1 && col <= 4;
    const bottomRightHome = row >= 10 && row <= 13 && col >= 10 && col <= 13;

    const center = row >= 6 && row <= 8 && col >= 6 && col <= 8;

    if (topLeftHome) {
      className += " base red-base";
      if (!activePlayerColors.has("red")) className += " inactive-base";
    } else if (topRightHome) {
      className += " base blue-base";
      if (!activePlayerColors.has("blue")) className += " inactive-base";
    } else if (bottomLeftHome) {
      className += " base green-base";
      if (!activePlayerColors.has("green")) className += " inactive-base";
    } else if (bottomRightHome) {
      className += " base yellow-base";
      if (!activePlayerColors.has("yellow")) className += " inactive-base";
    } else if (
      topLeftBaseArea ||
      topRightBaseArea ||
      bottomLeftBaseArea ||
      bottomRightBaseArea
    ) {
      className += " base-margin";
    } else if (center) {
      className += " center";
    } else if (mainRoute.includes(key)) {
      className += " path";
    } else {
      className += " blank";
    }

    if (homePathCells.red.includes(key)) {
      className += " red-home";
    }

    if (homePathCells.blue.includes(key)) {
      className += " blue-home";
    }

    if (homePathCells.green.includes(key)) {
      className += " green-home";
    }

    if (homePathCells.yellow.includes(key)) {
      className += " yellow-home";
    }

    if (row === 7 && col === 7) {
      className += " finish-cell";
    }

    const arrow = arrows[key];

    if (arrow) {
      className += ` start-safe start-safe-${arrow.color}`;

      if (isSafePlaceBlocked(key)) {
        className += " safe-blocked";
      }
    }

    if (yellowSafeSpaces.has(key) && !noSafeSpacesActive) {
      className += " yellow-safe";

      if (isSafePlaceBlocked(key)) {
        className += " safe-blocked";
      }
    }

    const piecesOnCell = getPiecesForCell(key);

    return (
      <div key={key} className={className}>
        {yellowSafeSpaces.has(key) && !noSafeSpacesActive && <Star />}
            {/* Hide yellow safe box styling when no safe spaces are active */}
        {arrow && (
          <span className={`ludo-arrow arrow-${arrow.color}`}>
            {arrow.symbol}
          </span>
        )}

        {row === 7 && col === 7 && (
          <div className="finish-square">
            <div className="finish-part finish-red" />
            <div className="finish-part finish-blue" />
            <div className="finish-part finish-green" />
            <div className="finish-part finish-yellow" />

            {finishedPiecesByColor.red > 0 && (
              <span className="finish-count finish-count-red">
                {finishedPiecesByColor.red}
              </span>
            )}

            {finishedPiecesByColor.blue > 0 && (
              <span className="finish-count finish-count-blue">
                {finishedPiecesByColor.blue}
              </span>
            )}

            {finishedPiecesByColor.green > 0 && (
              <span className="finish-count finish-count-green">
                {finishedPiecesByColor.green}
              </span>
            )}

            {finishedPiecesByColor.yellow > 0 && (
              <span className="finish-count finish-count-yellow">
                {finishedPiecesByColor.yellow}
              </span>
            )}

            {!hasFinishedPieces && <span className="crown">♕</span>}
          </div>
        )}

        {piecesOnCell.length > 0 && (
          <div className="token-stack">
            {piecesOnCell.map((piece) => (
              <Token
                key={`${piece.color}-${piece.pieceId}`}
                color={piece.color}
                pieceId={piece.pieceId}
                isMovable={canMovePiece(piece)}
                isShielded={isPieceOnSafeCell(piece)}
                onClick={() => handleMovePiece(piece.pieceId)}
              />
            ))}
          </div>
        )}
      </div>
    );
  });

  const renderPlayerCard = (color: Color) => {
    const playerMeta = displayPlayers[color] as any;
    const playerName = playerMeta.name;
    const displayName = playerMeta.displayName ?? playerName;
    const isActive = activePlayerColors.has(color);
    const score = getScore(backendSnapshot, playerName);
    const isCurrent = backendSnapshot?.currentPlayerName === playerName;
    const isWinner = backendSnapshot?.winnerId === playerName;

    return (
      <div
        className={`player-card ${color} ${
          isCurrent ? "active-player-card" : ""
        } ${isWinner ? "winner-player-card" : ""} ${
          !isActive ? "inactive-player-card" : ""
        }`}
      >
        <div className="player-avatar-wrap">
          <img src={playerMeta.avatar} alt={playerName} />
        </div>

        {isActive ? (
          <div className="player-card-info">
            <div className="player-card-topline">
              <strong>{displayName}</strong>
              {isCurrent && <span>TURN</span>}
              {isWinner && <span>WINNER</span>}
            </div>

            <div className="player-card-stats">
              <small>Score: {score.score}</small>
              <small>XP: {score.xp}</small>
            </div>
          </div>
        ) : (
          <div className="player-card-info" style={{ opacity: 0.5 }}>
            <div className="player-card-topline">
              <em style={{ color: "#999" }}>Inactive</em>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="game-board-page">
      <section className="ludo-table-layout">
        <aside className="player-side player-side-left">
          {renderPlayerCard("red")}
          {renderPlayerCard("green")}
        </aside>

        <section className="center-zone">
          <section className="board-zone">
            <div
              className={`current-player-dot current-player-dot-${
                currentPlayer?.color ?? "red"
              }`}
              title={`${currentPlayer?.name ?? "Player"} is playing`}
              aria-label={`${currentPlayer?.name ?? "Player"} is playing`}
            />

            <div className="premium-board-frame">
              <div className="premium-ludo-board">{cells}</div>
            </div>
          </section>

          <section className="dice-bottom-panel">
            <div className="compact-message">
              <strong>{shortStatusMessage}</strong>
            </div>

            <button
              className={`dice-display compact-dice clickable-dice dice-${
                currentPlayer?.color ?? "red"
              }`}
              type="button"
              disabled={!canRollDiceNow}
              onClick={handleRollDice}
              title={`Roll dice for ${currentPlayer?.name ?? "Player"}`}
              aria-label={`Roll dice for ${currentPlayer?.name ?? "Player"}`}
            >
              <DiceFace value={backendSnapshot?.lastDiceValue} />
            </button>

            <button
              className="dice-button compact-button"
              type="button"
              disabled={isBusy}
              onClick={handleBackToLobby}
            >
              Back to Lobby
            </button>

            <button
              className="dice-button compact-button new-game-button"
              type="button"
              disabled={isBusy}
              onClick={handleNewGame}
            >
              New
            </button>

            <button
              className="dice-button compact-button end-game-button"
              type="button"
              disabled={isBusy || !backendSnapshot}
              onClick={handleEndGame}
            >
              End Game
            </button>

            <div className="compact-level-center">
              <strong>L{selectedLevelNumber}</strong>
            </div>
          </section>
        </section>

        {/* Event notification card for AI moves and random events */}
        {recentEvent && (
          <div className="event-notification-card">
            <p>{recentEvent.message}</p>
          </div>
        )}

        <aside className="player-side player-side-right">
          {renderPlayerCard("blue")}
          {renderPlayerCard("yellow")}
        </aside>
      </section>

      {backendSnapshot?.isGameOver && (
        <div className="game-end-overlay">
          <div className={`game-end-card ${currentPlayer?.color ?? "red"}`}>
            <div className="game-end-badge">Winner</div>
            <h2>{backendSnapshot.winnerId}</h2>
            <p>The game is over. All pieces reached the goal.</p>

            <div className="game-end-actions">
              <button
                className="game-end-primary-button"
                type="button"
                onClick={handleNewGame}
              >
                Start New Game
              </button>
              <button
                className="game-end-secondary-button"
                type="button"
                onClick={handleBackToLobby}
              >
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default LudoBoard;

import { useEffect, useMemo, useRef, useState } from "react";
import "./LudoBoard.css";

import turtleAvatar from "../assets/avatars/turtle.jpeg";
import rabbitAvatar from "../assets/avatars/rabbit.jpeg";
import owlAvatar from "../assets/avatars/owl.jpeg";
import foxAvatar from "../assets/avatars/fox.jpeg";

import { getLevelSettings } from "../game/ludoRules";
import { clearActiveGameSession } from "../game/sessionCleanup";

import {
  createGame,
  getGame,
  restartGame,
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

type ActionEntry = {
  id: number;
  message: string;
  type: "capture" | "move" | "goal" | "roll" | "skip";
  cellKey?: string;
  color?: Color;
  timestamp: number;
};

type EventVisualSummary = {
  type: "EARTHQUAKE" | "FIRE" | "SHIELD" | "LIGHTNING" | null;
  message: string;
  pieceKeys: string[];
  saveRollsByPiece: Record<string, number>;
};

const DEFAULT_PLAYER_NAMES = ["Fox", "Turtle", "Rabbit", "Owl"];

const defaultPlayerNamesByColor: Record<Color, string> = {
  red: "Fox",
  blue: "Owl",
  green: "Turtle",
  yellow: "Rabbit",
};

const colorByPlayerName: Record<string, Color> = {
  Fox: "red",
  Owl: "blue",
  Turtle: "green",
  Rabbit: "yellow",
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

const AI_THINKING_DELAY_MS = 1000;
const AI_STEP_DELAY_MS = 1400;
const AI_RESULT_DELAY_MS = 1600;
const AI_EVENT_VISIBLE_MS = 3600;
const AI_MAX_ACTIONS_PER_LOOP = 16;
const CLIENT_SIDE_AI_ENABLED = false;
const ACTION_DEDUPE_WINDOW_MS = 2500;
const DICE_DISPLAY_VISIBLE_MS = 2200;
const DICE_ROLL_ANIMATION_MS = 850;
const DICE_ROLL_FRAME_MS = 90;
const AUTO_SKIP_DELAY_MS = 1800;

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

const playerColorsByIndex: Color[] = ["red", "green", "yellow", "blue"];

const demoColorEntryPoints: Record<Color, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};



function getGameIdFromSnapshot(snapshot: any, fallbackGameId = "") {
  return String(snapshot?.gameId ?? snapshot?.id ?? fallbackGameId ?? "");
}

function getFallbackPlayerName(index: number) {
  return DEFAULT_PLAYER_NAMES[index] ?? `Player ${index + 1}`;
}

function getFallbackColor(index: number): Color {
  return playerColorsByIndex[index] ?? "red";
}

function normalizeTrackIndex(index: number) {
  return ((index % 52) + 52) % 52;
}

function remapDemoTrackId(tileId: string, sourceColor: Color, targetColor: Color) {
  const trackMatch = tileId.match(/TRACK[_-]?(\d+)/i);
  if (!trackMatch) {
    return tileId;
  }

  const sourceEntry = demoColorEntryPoints[sourceColor];
  const targetEntry = demoColorEntryPoints[targetColor];
  const coreIndex = Number(trackMatch[1]);
  const remappedIndex = normalizeTrackIndex(coreIndex + (targetEntry - sourceEntry));

  return tileId.replace(/TRACK[_-]?\d+/i, `TRACK_${remappedIndex}`);
}

function remapDemoTileIdColor(tileId: unknown, sourceColor: Color, targetColor: Color) {
  if (typeof tileId !== "string" || !tileId) return tileId;
  if (sourceColor === targetColor) return tileId;

  const normalized = tileId.toUpperCase();
  if (normalized.includes("TRACK")) {
    return remapDemoTrackId(tileId, sourceColor, targetColor);
  }

  const tokenRegex = /red|blue|green|yellow/gi;
  if (!tokenRegex.test(tileId)) {
    return tileId;
  }

  return tileId.replace(tokenRegex, targetColor);
}

function getExplicitPlayerName(player: any): string | null {
  if (typeof player === "string") {
    const trimmed = player.trim();
    return trimmed ? trimmed : null;
  }

  const value = player?.name ?? player?.playerName ?? player?.player ?? player?.username ?? player?.id;
  if (value === undefined || value === null) {
    return null;
  }

  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function getExplicitPlayerColor(player: any): Color | null {
  if (player?.color !== undefined) {
    return normalizeColor(player.color);
  }

  if (player?.playerColor !== undefined) {
    return normalizeColor(player.playerColor);
  }

  if (player?.colorName !== undefined) {
    return normalizeColor(player.colorName);
  }

  return null;
}

function getPlayerNameFromBackend(player: any, index: number) {
  const explicitName = getExplicitPlayerName(player);
  return explicitName || `Player ${index + 1}`;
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
  return getExplicitPlayerColor(player) ?? getFallbackColor(index);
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

export function normalizeGameSnapshot(
  snapshot: GameSnapshot | any,
  fallbackGameId = "",
  previousSnapshot?: GameSnapshot | null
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

  const previousPlayers = Array.isArray(previousSnapshot?.players) ? previousSnapshot.players : [];
  const previousPlayersByName = new Map<string, { name: string; color: Color }>();
  const previousPlayersByColor = new Map<Color, { name: string; color: Color }>();

  previousPlayers.forEach((previousPlayer: any, previousIndex: number) => {
    const previousName = getExplicitPlayerName(previousPlayer) ?? getPlayerNameFromBackend(previousPlayer, previousIndex);
    const previousColor = getExplicitPlayerColor(previousPlayer) ?? getFallbackColor(previousIndex);

    if (previousName) {
      previousPlayersByName.set(previousName.trim().toLowerCase(), { name: previousName, color: previousColor });
    }
    previousPlayersByColor.set(previousColor, { name: previousName, color: previousColor });
  });

  const playersWithIdentity = deduplicatedPlayers.map((player: any, index: number) => {
    const explicitName = getExplicitPlayerName(player);
    const explicitColor = getExplicitPlayerColor(player);
    const isRealPlayerFromBackend = hasRealPlayerData && index < (Array.isArray(rawSnapshot.players) ? rawSnapshot.players.length : 0);
    const previousMatchByName = explicitName
      ? previousPlayersByName.get(explicitName.trim().toLowerCase())
      : undefined;
    const previousMatchByColor = explicitColor
      ? previousPlayersByColor.get(explicitColor)
      : undefined;
    const previousIndex = explicitName
      ? previousPlayers.findIndex((previousPlayer: any, previousIndex: number) => {
          const candidateName = getExplicitPlayerName(previousPlayer) ?? getPlayerNameFromBackend(previousPlayer, previousIndex);
          return candidateName && candidateName.trim().toLowerCase() === explicitName.trim().toLowerCase();
        })
      : explicitColor
        ? previousPlayers.findIndex((previousPlayer: any, previousIndex: number) => {
            const candidateColor = getExplicitPlayerColor(previousPlayer) ?? getFallbackColor(previousIndex);
            return candidateColor === explicitColor;
          })
        : undefined;

    const color = explicitColor ?? previousMatchByName?.color ?? previousMatchByColor?.color ?? getPlayerColor(player, index);
    const name = isRealPlayerFromBackend
      ? (explicitName ?? previousMatchByName?.name ?? previousMatchByColor?.name ?? getPlayerNameFromBackend(player, index))
      : getPlayerName(player, index, color);
    const previousPlayer = previousPlayers.find((candidate: any, candidateIndex: number) => {
      const candidateName = getExplicitPlayerName(candidate) ?? getPlayerNameFromBackend(candidate, candidateIndex);
      const candidateColor = getExplicitPlayerColor(candidate) ?? getFallbackColor(candidateIndex);
      const currentName = explicitName ?? getPlayerNameFromBackend(player, index);
      return (
        (currentName && candidateName && candidateName.trim().toLowerCase() === currentName.trim().toLowerCase()) ||
        candidateColor === color
      );
    });

    const previousFigures = Array.isArray(previousPlayer?.figures)
      ? previousPlayer.figures
      : Array.isArray(previousPlayer?.pieces)
        ? previousPlayer.pieces
        : Array.isArray(previousPlayer?.pawns)
          ? previousPlayer.pawns
          : Array.isArray(previousPlayer?.tokens)
            ? previousPlayer.tokens
            : Array.isArray(previousPlayer?.figures)
              ? previousPlayer.figures
              : [];

    const rawFigures =
      player?.figures ??
      player?.pieces ??
      player?.pawns ??
      player?.tokens ??
      player?.figuren ??
      previousFigures;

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
      previousIndex,
      currentIndex: index,
    };
  });

  const players = playersWithIdentity
    .sort((left, right) => {
      const leftIndex = left.previousIndex ?? Number.MAX_SAFE_INTEGER;
      const rightIndex = right.previousIndex ?? Number.MAX_SAFE_INTEGER;

      if (leftIndex !== rightIndex) {
        return leftIndex - rightIndex;
      }

      return left.currentIndex - right.currentIndex;
    })
    .map(({ previousIndex: _previousIndex, currentIndex: _currentIndex, ...player }) => player);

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

  const rawDiceValue =
    rawSnapshot.lastDiceValue ??
    rawSnapshot.diceValue ??
    payload.lastDiceValue ??
    payload.diceValue ??
    null;
  const lastDiceValue =
    rawDiceValue === null || rawDiceValue === undefined || rawDiceValue === ""
      ? null
      : Number(rawDiceValue);

  const normalizedDiceValue =
    lastDiceValue !== null && Number.isInteger(lastDiceValue) && lastDiceValue >= 1 && lastDiceValue <= 6
      ? lastDiceValue
      : null;

  const gameId = getGameIdFromSnapshot(rawSnapshot, fallbackGameId || getGameIdFromSnapshot(payload, ""));

  return {
    ...rawSnapshot,
    ...payload,
    gameId,
    id: gameId,
    players,
    currentPlayerName,
    currentTurn: currentPlayerName,
    lastDiceValue: normalizedDiceValue,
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
  if (current.isGameOver !== next.isGameOver) return false;
  if (current.winnerId !== next.winnerId) return false;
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

function getExplicitColor(value: unknown): Color | null {
  const normalized = String(value ?? "").toLowerCase();

  if (normalized.includes("red")) return "red";
  if (normalized.includes("blue")) return "blue";
  if (normalized.includes("green")) return "green";
  if (normalized.includes("yellow")) return "yellow";

  return null;
}

function normalizeColor(value: unknown): Color {
  return getExplicitColor(value) ?? "red";
}

function buildPieceKey(color: Color | string, pieceId: number | string) {
  return `${String(color).toLowerCase()}-${String(pieceId)}`;
}

function getEventVisualSummary(snapshot: GameSnapshot | null | any): EventVisualSummary {
  if (!snapshot) {
    return { type: null, message: "", pieceKeys: [], saveRollsByPiece: {} };
  }

  const rawEvent = snapshot.lastRandomEvent;
  const eventType = String(rawEvent?.type ?? "").toUpperCase();
  const players = Array.isArray(snapshot.players) ? snapshot.players : [];
  const colorByPlayerName = new Map<string, Color>();

  players.forEach((player: any) => {
    const color = normalizeColor(player?.color);
    const name = String(player?.name ?? "").trim().toLowerCase();
    if (name) {
      colorByPlayerName.set(name, color);
    }
  });

  const pieceKeys: string[] = [];
  const saveRollsByPiece: Record<string, number> = {};

  const addPiece = (playerName: unknown, figureId: unknown, saveRoll?: number) => {
    const normalizedName = String(playerName ?? "").trim().toLowerCase();
    const color = colorByPlayerName.get(normalizedName) ?? "red";
    const id = Number(figureId);

    if (!Number.isInteger(id)) {
      return;
    }

    const pieceKey = buildPieceKey(color, id);
    if (!pieceKeys.includes(pieceKey)) {
      pieceKeys.push(pieceKey);
    }

    if (Number.isInteger(saveRoll)) {
      saveRollsByPiece[pieceKey] = Number(saveRoll);
    }
  };

  if (Array.isArray(rawEvent?.affected)) {
    rawEvent.affected.forEach((affectedFigure: any) => {
      addPiece(affectedFigure?.playerName, affectedFigure?.figureId);
    });
  }

  if (Array.isArray(snapshot.figuresOnFire)) {
    snapshot.figuresOnFire.forEach((entry: any) => {
      addPiece(entry?.playerName, entry?.figureId, entry?.saveRoll);
    });
  }

  const fireAffected = Array.isArray(rawEvent?.affected) ? rawEvent.affected : [];
  const fireRescueFailed = fireAffected.some((entry: any) =>
    entry?.onFire === false &&
    String(entry?.fromTileId ?? "") !== String(entry?.toTileId ?? "")
  );
  const fireRescueSucceeded = fireAffected.some((entry: any) =>
    entry?.onFire === false &&
    String(entry?.fromTileId ?? "") === String(entry?.toTileId ?? "")
  );
  const fireMessage = fireRescueFailed
    ? "Fire rescue failed. A piece returned to base."
    : fireRescueSucceeded
      ? "Fire rescue succeeded. The piece stays safe."
      : "Fire! A piece is at risk.";

  const messageByType: Record<string, string> = {
    EARTHQUAKE: "Earthquake! Pieces shifted.",
    FIRE: fireMessage,
    SHIELD: "Shield! A piece is protected.",
    LIGHTNING: "Lightning! This turn grants an extra roll.",
  };

  return {
    type: (eventType === "EARTHQUAKE" || eventType === "FIRE" || eventType === "SHIELD" || eventType === "LIGHTNING"
      ? eventType
      : null) as EventVisualSummary["type"],
    message: messageByType[eventType] ?? "",
    pieceKeys,
    saveRollsByPiece,
  };
}

function getSavedLevel() {
  return localStorage.getItem("ludo-level") || "0";
}

function getSelectedLevelNumber() {
  const level = Number(getSavedLevel());
  return [0, 1, 2, 3, 4].includes(level) ? level : 0;
}

function readLocalStorageValue(keys: string[]) {
  for (const key of keys) {
    const value = localStorage.getItem(key);
    if (value && value.trim()) {
      return value.trim();
    }
  }

  return "";
}

function isGenericPlayerName(name: string, color: Color, index?: number) {
  const normalizedName = name.trim().toLowerCase();
  const defaultName = defaultPlayerNamesByColor[color].toLowerCase();

  return (
    normalizedName === "guest" ||
    normalizedName === defaultName ||
    normalizedName === `player ${index !== undefined ? index + 1 : 1}` ||
    /^player\s*\d+$/i.test(normalizedName)
  );
}

function getVisiblePlayerDisplayName(name: string, color: Color) {
  const trimmedName = String(name ?? "").trim();
  return trimmedName || defaultPlayerNamesByColor[color];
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

function getBotPlayerNames() {
  if (localStorage.getItem("game-mode") !== "bot-match") {
    return [];
  }

  try {
    const botNames = localStorage.getItem("lobby-bot-names");
    if (botNames) {
      const parsed = JSON.parse(botNames);
      if (Array.isArray(parsed)) {
        return parsed.filter((name) => String(name).trim()).slice(0, 3);
      }
    }
  } catch {
    return [];
  }

  return [];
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

function namesMatch(left: unknown, right: unknown) {
  return String(left ?? "").trim().toLowerCase() === String(right ?? "").trim().toLowerCase();
}

function getCurrentPlayerEntry(snapshot: GameSnapshot | null | any, allowFallback = false) {
  if (!snapshot || !Array.isArray(snapshot.players) || snapshot.players.length === 0) {
    return null;
  }

  const turnName = String(snapshot.currentPlayerName ?? snapshot.currentTurn ?? "").trim();

  let player = snapshot.players.find((entry: any) =>
    namesMatch(entry?.name, turnName) ||
    namesMatch(entry?.playerName, turnName) ||
    namesMatch(entry?.id, turnName) ||
    namesMatch(entry?.playerId, turnName) ||
    namesMatch(entry?.gid, turnName)
  );

  const colorHint = getExplicitColor(turnName);
  if (!player && colorHint) {
    player = snapshot.players.find(
      (entry: any) => normalizeColor(entry?.color) === colorHint
    );
  }

  if (!player && allowFallback) {
    player = snapshot.players[0];
  }

  if (!player) {
    return null;
  }

  return {
    ...player,
    name: String(player?.name ?? player?.playerName ?? turnName),
    color: normalizeColor(player?.color),
  };
}

function pieceBelongsToPlayer(piece: PieceOnBoard, player: any) {
  if (!player) return false;

  const playerName = String(player?.name ?? player?.playerName ?? "").trim();

  if (piece.playerName && playerName && namesMatch(piece.playerName, playerName)) {
    return true;
  }

  return piece.color === normalizeColor(player?.color);
}

function getPiecesFromSnapshot(snapshot: GameSnapshot | null): PieceOnBoard[] {
  if (!snapshot || !Array.isArray(snapshot.players)) return [];

  return snapshot.players.flatMap((player: any) => {
    const color = normalizeColor(player.color);
    const figures = Array.isArray(player.figures) ? player.figures : [];

    return figures.map((figure: any, figureIndex: number) => ({
      color,
      pieceId: getFigureId(figure, figureIndex),
      tileId: getFigureTileId(figure, color, figureIndex),
      playerName: String(player.name ?? player.playerName ?? player.id ?? ""),
      isFinished:
        isBackendFinishedTile(figure.currentTileId) ||
        String(figure.state ?? "").toUpperCase().includes("FINISH"),
      isShielded: Boolean(figure.isShielded),
    }));
  });
}

function getBackendMovePieceIds(snapshot: GameSnapshot | null | any) {
  if (!snapshot) return null;

  const moveLists = [
    snapshot.validMoves,
    snapshot.legalMoves,
    snapshot.availableMoves,
    snapshot.possibleMoves,
    snapshot.movablePieces,
    snapshot.currentPlayerValidMoves,
    snapshot.currentValidMoves,
    snapshot.moveOptions,
  ];

  const currentName = String(snapshot.currentPlayerName ?? snapshot.currentTurn ?? "").trim();
  const foundList = moveLists.find((list) => Array.isArray(list));

  if (!Array.isArray(foundList)) {
    return null;
  }

  const ids = new Set<number>();

  foundList.forEach((move: any) => {
    const movePlayerName =
      move?.playerName ?? move?.currentPlayerName ?? move?.player?.name ?? move?.ownerName;

    if (movePlayerName && currentName && !namesMatch(movePlayerName, currentName)) {
      return;
    }

    const rawId =
      typeof move === "number" || typeof move === "string"
        ? move
        : move?.pieceId ??
          move?.figureId ??
          move?.id ??
          move?.piece?.id ??
          move?.figure?.id ??
          move?.pawnId ??
          move?.tokenId;

    const id = Number(rawId);
    if (Number.isInteger(id)) {
      ids.add(id);
    }
  });

  return ids;
}

function canPieceMoveInSnapshot(snapshot: GameSnapshot | null, piece: PieceOnBoard) {
  if (!snapshot || snapshot.isGameOver) return false;

  const currentPlayer = getCurrentPlayerEntry(snapshot, false);
  if (!currentPlayer) return false;
  if (!pieceBelongsToPlayer(piece, currentPlayer)) return false;

  const diceValue = snapshot.lastDiceValue;
  if (diceValue === null || diceValue === undefined) return false;
  if (piece.isFinished) return false;

  const backendMovePieceIds = getBackendMovePieceIds(snapshot);
  if (backendMovePieceIds !== null) {
    return backendMovePieceIds.has(piece.pieceId);
  }

  if (isPieceInBase(piece) && diceValue !== 6) {
    return false;
  }

  return true;
}

function getMovablePiecesFromSnapshot(snapshot: GameSnapshot | null) {
  return getPiecesFromSnapshot(snapshot).filter((piece) =>
    canPieceMoveInSnapshot(snapshot, piece)
  );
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
  isCurrentPlayerPiece?: boolean;
  isAnimating?: boolean;
  stackIndex?: number;
  eventType?: "earthquake" | "fire" | "shield" | null;
  saveRoll?: number | null;
  onClick?: (pieceId: number, color: Color) => void;
};

function Token({
  color,
  pieceId,
  isMovable = false,
  isShielded = false,
  isCurrentPlayerPiece = false,
  isAnimating = false,
  stackIndex = 0,
  eventType = null,
  saveRoll = null,
  onClick,
}: TokenProps) {
  const clickable = isMovable && pieceId !== undefined && Boolean(onClick);

  return (
    <div
      className={`ludo-token ${color} ${isMovable ? "playable" : ""} ${
        isShielded ? "shielded" : ""
      } ${isCurrentPlayerPiece ? "current-player-piece" : ""} ${
        isAnimating ? "walking-piece" : ""
      } ${eventType ? `event-${eventType}` : ""}`}
      style={{ animationDelay: `${stackIndex * 70}ms` }}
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
    >
      {eventType === "fire" && saveRoll !== null && saveRoll !== undefined && (
        <span className="token-event-badge fire-badge">Save {saveRoll}</span>
      )}
      {eventType === "shield" && <span className="token-event-badge shield-badge">🛡</span>}
      {eventType === "earthquake" && <span className="token-event-badge quake-badge">⛰</span>}
    </div>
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
  const [actionHistory, setActionHistory] = useState<ActionEntry[]>([]);
  const [captureFlashCell, setCaptureFlashCell] = useState<string | null>(null);
  const [activeMovePiece, setActiveMovePiece] = useState<string | null>(null);
  const [isBoardShaking, setIsBoardShaking] = useState(false);
  const [activeEvent, setActiveEvent] = useState<EventVisualSummary | null>(null);
  const [displayedDiceValue, setDisplayedDiceValue] = useState<number | null>(null);
  const [isDiceRolling, setIsDiceRolling] = useState(false);

  // Refs used by realtime handlers and AI loop
  const backendSnapshotRef = useRef<GameSnapshot | null>(null);
  const eventTimeoutRef = useRef<number | null>(null);
  const diceDisplayTimeoutRef = useRef<number | null>(null);
  const diceRollIntervalRef = useRef<number | null>(null);
  const diceRollTimeoutRef = useRef<number | null>(null);
  const captureFlashTimeoutRef = useRef<number | null>(null);
  const moveAnimationTimeoutRef = useRef<number | null>(null);
  const boardShakeTimeoutRef = useRef<number | null>(null);
  const eventVisualTimeoutRef = useRef<number | null>(null);
  const autoSkipTurnRef = useRef<string | null>(null);
  const lastProcessedEventSnapshotRef = useRef<GameSnapshot | null>(null);

  // Determine if safe spaces should be inactive based on level settings
  const noSafeSpacesActive = useMemo(() => {
    const levelSettings = getLevelSettings(selectedLevelNumber);
    return levelSettings.noSafeSpaces;
  }, [selectedLevelNumber]);

  const currentTurnPlayerForActions = backendSnapshot
    ? getCurrentPlayerEntry(backendSnapshot, true)
    : null;
  const isCurrentTurnAi = Boolean(currentTurnPlayerForActions?.isAI);
  const localPlayerName = localStorage.getItem("ludo-user") || "";
  const isOfflineGameSession = localStorage.getItem("game-mode") === "offline";
  const canActForCurrentTurn =
    isOfflineGameSession ||
    !backendSnapshot ||
    namesMatch(backendSnapshot.currentPlayerName, localPlayerName);

  const canRollDiceNow =
    Boolean(backendSnapshot) &&
    !backendSnapshot?.isGameOver &&
    backendSnapshot?.lastDiceValue === null &&
    !isBusy &&
    !isCurrentTurnAi &&
    canActForCurrentTurn;

  const canSkipMoveNow =
    Boolean(backendSnapshot) &&
    !backendSnapshot?.isGameOver &&
    backendSnapshot?.lastDiceValue !== null &&
    !isBusy &&
    !isCurrentTurnAi &&
    canActForCurrentTurn;

  const canActForSnapshot = (snapshot: GameSnapshot | null) => {
    if (!snapshot) return false;
    return isOfflineGameSession || namesMatch(snapshot.currentPlayerName, localPlayerName);
  };

  const displayPlayers = useMemo(() => {
    const result: Record<
      Color,
      {
        name: string;
        avatar: string;
        color: Color;
        isAI: boolean;
        displayName?: string;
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
      Object.keys(result).forEach((k) => {
        const c = k as Color;

        result[c] = {
          ...result[c],
          name: defaultPlayerNamesByColor[c],
          displayName: defaultPlayerNamesByColor[c],
        };
      });

      return result;
    }

    backendSnapshot.players.forEach((player, idx) => {
      const color = normalizeColor(player.color);

      const backingName = player.name || defaultPlayerNamesByColor[color];

      result[color] = {
        name: backingName,
        displayName: getVisiblePlayerDisplayName(backingName, color),
        avatar: playerAvatarsByColor[color],
        color,
        isAI: Boolean(player.isAI),
      };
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
    return getPiecesFromSnapshot(backendSnapshot);
  }, [backendSnapshot]);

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
    const player = getCurrentPlayerEntry(backendSnapshot, true);

    if (!player) return null;

    return {
      name: player.name,
      color: normalizeColor(player.color),
    };
  }, [backendSnapshot]);

  const shortStatusMessage = useMemo(() => {
    if (connectionError) return "Error";

    if (!backendSnapshot) {
      return statusMessage === "Loading game..." ? "Loading" : statusMessage;
    }

    if (backendSnapshot.isGameOver) return "Game over";

    if (backendSnapshot.lastDiceValue === null) {
      return `${backendSnapshot.currentPlayerName}: roll`;
    }

    return `${backendSnapshot.currentPlayerName}: move`;
  }, [backendSnapshot, connectionError, statusMessage]);

  const formatActionMessage = (message: string) => {
    const cleanedMessage = message.trim();

    const movedMatch = cleanedMessage.match(/^(.+?) moved (?:a piece|piece \d+)(?: to tile .+)?$/i);
    if (movedMatch) {
      return `${movedMatch[1]} moved a piece`;
    }

    const capturedMatch = cleanedMessage.match(/^(.+?) captured (.+?)'s piece(?: \d+)?(?: on tile .+)?$/i);
    if (capturedMatch) {
      return `${capturedMatch[1]} captured ${capturedMatch[2]}'s piece`;
    }

    const skippedMatch = cleanedMessage.match(/^(.+?) skipped (?:turn|the turn)$/i);
    if (skippedMatch) {
      return `${skippedMatch[1]} skipped the turn`;
    }

    return cleanedMessage;
  };

  const pushAction = (
    message: string,
    type: ActionEntry["type"],
    cellKey?: string,
    color?: Color
  ) => {
    const now = Date.now();
    const actionMessage = formatActionMessage(message);
    setActionHistory((prev) => {
      const alreadyShown = prev.some(
        (action) =>
          action.message === actionMessage &&
          action.type === type &&
          now - action.timestamp < ACTION_DEDUPE_WINDOW_MS
      );

      if (alreadyShown) {
        return prev;
      }

      return [
        {
          id: now + Math.floor(Math.random() * 1000),
          message: actionMessage,
          type,
          cellKey,
          color,
          timestamp: now,
        },
        ...prev,
      ].slice(0, 6);
    });
  };

  const getRandomDiceValue = () => Math.floor(Math.random() * 6) + 1;

  const stopDiceRollAnimation = () => {
    if (diceRollIntervalRef.current) {
      window.clearInterval(diceRollIntervalRef.current);
      diceRollIntervalRef.current = null;
    }
    if (diceRollTimeoutRef.current) {
      window.clearTimeout(diceRollTimeoutRef.current);
      diceRollTimeoutRef.current = null;
    }
  };

  const startDiceRollingPreview = () => {
    if (diceDisplayTimeoutRef.current) {
      window.clearTimeout(diceDisplayTimeoutRef.current);
      diceDisplayTimeoutRef.current = null;
    }

    stopDiceRollAnimation();
    setIsDiceRolling(true);
    setDisplayedDiceValue(getRandomDiceValue());
    diceRollIntervalRef.current = window.setInterval(() => {
      setDisplayedDiceValue(getRandomDiceValue());
    }, DICE_ROLL_FRAME_MS);
  };

  const showDiceValue = (value: unknown) => {
    const numericValue = Number(value);
    if (!Number.isInteger(numericValue) || numericValue < 1 || numericValue > 6) {
      return;
    }

    if (!diceRollIntervalRef.current) {
      startDiceRollingPreview();
    }

    if (diceRollTimeoutRef.current) {
      window.clearTimeout(diceRollTimeoutRef.current);
    }

    diceRollTimeoutRef.current = window.setTimeout(() => {
      if (diceRollIntervalRef.current) {
        window.clearInterval(diceRollIntervalRef.current);
        diceRollIntervalRef.current = null;
      }

      setDisplayedDiceValue(numericValue);
      setIsDiceRolling(false);
      diceRollTimeoutRef.current = null;

      if (diceDisplayTimeoutRef.current) {
        window.clearTimeout(diceDisplayTimeoutRef.current);
      }
      diceDisplayTimeoutRef.current = window.setTimeout(() => {
        setDisplayedDiceValue(null);
        diceDisplayTimeoutRef.current = null;
      }, DICE_DISPLAY_VISIBLE_MS);
    }, DICE_ROLL_ANIMATION_MS);
  };

  const clearDiceValue = () => {
    stopDiceRollAnimation();
    setIsDiceRolling(false);
    setDisplayedDiceValue(null);
    if (diceDisplayTimeoutRef.current) {
      window.clearTimeout(diceDisplayTimeoutRef.current);
      diceDisplayTimeoutRef.current = null;
    }
  };

  const commitBackendSnapshot = (snapshot: GameSnapshot | null) => {
    backendSnapshotRef.current = snapshot;
    setBackendSnapshot(snapshot);
    if (snapshot?.lastDiceValue === null || snapshot?.lastDiceValue === undefined) {
      if (
        !diceRollIntervalRef.current &&
        !diceRollTimeoutRef.current &&
        !diceDisplayTimeoutRef.current
      ) {
        clearDiceValue();
      }
      return;
    }
  };

  const showGameplayEvent = (
    message: string,
    type: ActionEntry["type"] = "move",
    color?: Color,
    addToHistory = true
  ) => {
    const actionMessage = formatActionMessage(message);
    setStatusMessage(actionMessage);
    setRecentEvent({
      message: actionMessage,
      timestamp: Date.now(),
    });

    if (addToHistory) {
      pushAction(actionMessage, type, undefined, color);
    }

    if (eventTimeoutRef.current) {
      window.clearTimeout(eventTimeoutRef.current);
    }

    eventTimeoutRef.current = window.setTimeout(() => {
      setRecentEvent(null);
      eventTimeoutRef.current = null;
    }, AI_EVENT_VISIBLE_MS);
  };

  const getRealtimeActionType = (eventType: unknown): ActionEntry["type"] => {
    switch (String(eventType ?? "").toUpperCase()) {
      case "DICE_ROLLED":
        return "roll";
      case "TURN_SKIPPED":
        return "skip";
      case "PIECE_CAPTURED":
        return "capture";
      case "PIECE_MOVED":
        return "move";
      default:
        return "move";
    }
  };

  const getRealtimeActionColor = (event: any): Color | undefined => {
    if (event?.playerColor) {
      return normalizeColor(event.playerColor);
    }

    const player = backendSnapshotRef.current?.players?.find((entry) =>
      namesMatch(entry.name, String(event?.playerId ?? event?.playerName ?? "")),
    );
    return player ? normalizeColor(player.color) : undefined;
  };

  const refreshGameStateAfterActionError = async (message: string) => {
    const shouldRefresh =
      message === "Forbidden player action" ||
      /^Not .+'s turn\. Current: .+\.$/.test(message) ||
      message === "Move or skip before rolling again." ||
      message === "Dice must be rolled before a move request." ||
      message.startsWith("Dice mismatch.") ||
      message === "Cannot skip before rolling dice." ||
      message.startsWith("Cannot skip");

    if (!shouldRefresh || !backendGameId) {
      return false;
    }

    try {
      const latestGame = await getGame(backendGameId);
      const normalizedLatestGame = normalizeGameSnapshot(
        latestGame,
        backendGameId,
        backendSnapshotRef.current,
      );
      commitBackendSnapshot(normalizedLatestGame);
      setStatusMessage(`${message} Game state refreshed.`);
      return true;
    } catch {
      return false;
    }
  };

  const syncLatestGameSnapshot = async () => {
    if (!backendGameId || isOfflineGameSession) {
      return backendSnapshotRef.current;
    }

    try {
      const latestGame = await getGame(backendGameId);
      const latestSnapshot = normalizeGameSnapshot(
        latestGame,
        backendGameId,
        backendSnapshotRef.current,
      );
      if (!areGameSnapshotsEqual(backendSnapshotRef.current, latestSnapshot)) {
        commitBackendSnapshot(latestSnapshot);
      }
      return latestSnapshot;
    } catch {
      return backendSnapshotRef.current;
    }
  };

  useEffect(() => {
    if (!backendSnapshot) {
      lastProcessedEventSnapshotRef.current = null;
      return;
    }

    const previousSnapshot = lastProcessedEventSnapshotRef.current;
    const previousSummary = getEventVisualSummary(previousSnapshot);
    const currentSummary = getEventVisualSummary(backendSnapshot);
    const previousKey = `${previousSummary.type ?? "none"}:${previousSummary.pieceKeys.join("|")}:${Object.entries(previousSummary.saveRollsByPiece).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}:${value}`).join(",")}`;
    const currentKey = `${currentSummary.type ?? "none"}:${currentSummary.pieceKeys.join("|")}:${Object.entries(currentSummary.saveRollsByPiece).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `${key}:${value}`).join(",")}`;

    if (!previousSnapshot) {
      lastProcessedEventSnapshotRef.current = backendSnapshot;
      return;
    }

    if (previousKey !== currentKey) {
      if (currentSummary.type) {
        setActiveEvent(currentSummary);
        showGameplayEvent(currentSummary.message, "move", currentPlayer?.color, true);

        if (currentSummary.type === "EARTHQUAKE") {
          setIsBoardShaking(true);
          if (boardShakeTimeoutRef.current) {
            window.clearTimeout(boardShakeTimeoutRef.current);
          }
          boardShakeTimeoutRef.current = window.setTimeout(() => {
            setIsBoardShaking(false);
            boardShakeTimeoutRef.current = null;
          }, 900);
        }

        if (eventVisualTimeoutRef.current) {
          window.clearTimeout(eventVisualTimeoutRef.current);
        }
        eventVisualTimeoutRef.current = window.setTimeout(() => {
          setActiveEvent(null);
          eventVisualTimeoutRef.current = null;
        }, 2400);
      } else {
        setActiveEvent(null);
      }
    }

    lastProcessedEventSnapshotRef.current = backendSnapshot;
  }, [backendSnapshot, currentPlayer?.color]);

  const getPieceEventVisual = (piece: PieceOnBoard) => {
    const pieceKey = buildPieceKey(piece.color, piece.pieceId);
    const playerColorMap = new Map<string, Color>();

    if (Array.isArray(backendSnapshot?.players)) {
      backendSnapshot.players.forEach((player: any) => {
        const name = String(player?.name ?? "").trim().toLowerCase();
        if (name) {
          playerColorMap.set(name, normalizeColor(player?.color));
        }
      });
    }

    const resolveColor = (playerName?: string) => {
      const normalizedName = String(playerName ?? "").trim().toLowerCase();
      return playerColorMap.get(normalizedName) ?? piece.color;
    };

    const isFirePiece = Array.isArray(backendSnapshot?.figuresOnFire)
      ? backendSnapshot.figuresOnFire.some((entry: any) => {
          const entryColor = resolveColor(entry?.playerName);
          const entryKey = buildPieceKey(entryColor, entry?.figureId ?? -1);
          return entryKey === pieceKey;
        })
      : false;

    const saveRoll = Array.isArray(backendSnapshot?.figuresOnFire)
      ? backendSnapshot.figuresOnFire.find((entry: any) => {
          const entryColor = resolveColor(entry?.playerName);
          const entryKey = buildPieceKey(entryColor, entry?.figureId ?? -1);
          return entryKey === pieceKey;
        })?.saveRoll
      : undefined;

    if (activeEvent?.type === "EARTHQUAKE" && activeEvent.pieceKeys.includes(pieceKey)) {
      return { type: "earthquake" as const, saveRoll: null };
    }

    if (isFirePiece || (activeEvent?.type === "FIRE" && activeEvent.pieceKeys.includes(pieceKey))) {
      return { type: "fire" as const, saveRoll: saveRoll ?? null };
    }

    if (piece.isShielded || (activeEvent?.type === "SHIELD" && activeEvent.pieceKeys.includes(pieceKey))) {
      return { type: "shield" as const, saveRoll: null };
    }

    return { type: null, saveRoll: null };
  };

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

    return piecesOnSameCell;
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

  const normalizeTileToCell = (tileId: unknown) => {
    if (typeof tileId !== "string" || !tileId.trim()) {
      return undefined;
    }

    if (/^\d{1,2}-\d{1,2}$/.test(tileId)) {
      return tileId;
    }

    const mappedCell = backendTileToCell(tileId);
    return mappedCell && /^\d{1,2}-\d{1,2}$/.test(mappedCell)
      ? mappedCell
      : undefined;
  };

  const canMovePiece = (piece: PieceOnBoard) => {
    return canActForCurrentTurn && canPieceMoveInSnapshot(backendSnapshot, piece);
  };

  const movablePiecesForCurrentPlayer = useMemo(() => {
    return allPieces.filter((piece) => canMovePiece(piece));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allPieces,
    backendSnapshot?.currentPlayerName,
    backendSnapshot?.lastDiceValue,
    backendSnapshot?.isGameOver,
    currentPlayer?.color,
  ]);

  const initializeGame = async () => {
    setIsBusy(true);
    setConnectionError("");

    try {
      const requestedGameId = new URLSearchParams(window.location.search).get("gameId");
      const savedGameId = requestedGameId || localStorage.getItem("game-id");
      const hasLobbyRequestedGameId = Boolean(requestedGameId);

      const finishedGameId = localStorage.getItem("finished-game-id");
      if (finishedGameId && finishedGameId === savedGameId) {
        commitBackendSnapshot({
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

          const normalizedSavedGame = normalizeGameSnapshot(savedGame, savedGameId, backendSnapshotRef.current);

          commitBackendSnapshot(normalizedSavedGame);
          setBackendGameId(normalizedSavedGame.gameId);
          localStorage.setItem("game-id", normalizedSavedGame.gameId);
          setStatusMessage("Game loaded.");
          return;
        } catch {
          if (hasLobbyRequestedGameId) {
            setBackendGameId(savedGameId);
            setStatusMessage("Waiting for the game to become available.");
            return;
          }

          localStorage.removeItem("game-id");
        }
      }

      const createdGame = await createGame(
        selectedLevelNumber,
        getPlayerNames(),
        getBotPlayerNames()
      );

      const normalizedCreatedGame = normalizeGameSnapshot(createdGame, "", backendSnapshotRef.current);
      const createdGameId = normalizedCreatedGame.gameId;

      localStorage.setItem("game-id", createdGameId);
      commitBackendSnapshot(normalizedCreatedGame);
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
    const unsubscribeUpdates = subscribeToGameUpdates(async (game) => {
      if (game?.gameId || game?.id) {
        let normalizedGame = normalizeGameSnapshot(game, backendGameId, backendSnapshotRef.current);

        // If the update indicates it's an AI's turn but the realtime payload lacks AI details,
        // fetch the authoritative snapshot from the server to ensure we have the dice/move info.
        const lastSnapshot = backendSnapshotRef.current;
        let currentPlayer = normalizedGame.players?.find((p) => p.name === normalizedGame.currentPlayerName);
        if (backendGameId && currentPlayer?.isAI && lastSnapshot?.currentPlayerName !== normalizedGame.currentPlayerName) {
          try {
            // Re-fetch authoritative server snapshot; retry briefly to capture fast AI rolls
            let serverNorm = null;
            const maxAttempts = 4;
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
              const serverState = await getGame(backendGameId);
              serverNorm = normalizeGameSnapshot(serverState, backendGameId, lastSnapshot);
              // If we have a new dice value compared to lastSnapshot, use it immediately
              if (serverNorm.lastDiceValue !== null && serverNorm.lastDiceValue !== lastSnapshot?.lastDiceValue) {
                normalizedGame = serverNorm;
                break;
              }
              // If this is the last attempt, fall back to using the most recent server snapshot
              if (attempt === maxAttempts - 1) {
                normalizedGame = serverNorm;
                break;
              }
              // Wait briefly for AI to perform roll and update server
              // eslint-disable-next-line no-await-in-loop
              await new Promise((res) => setTimeout(res, 80));
            }
          } catch (e) {
            console.error("Failed to refetch game for AI update", e);
          }
        }

        // Generate event messages for dice rolls, AI moves and random events

        // Re-evaluate current player after any possible server refetch above
        currentPlayer = normalizedGame.players?.find((p) => p.name === normalizedGame.currentPlayerName);

        // If dice value changed since the last known snapshot, log the roll for whoever rolled (AI or human)
        if (
          normalizedGame.lastDiceValue !== null &&
          normalizedGame.lastDiceValue !== lastSnapshot?.lastDiceValue
        ) {
          const rollerName = String(normalizedGame.currentPlayerName ?? "");
          const rollerEntry = normalizedGame.players?.find((p) => namesMatch(p.name, rollerName)) as any;
          const rollerColor = normalizeColor(rollerEntry?.color ?? currentPlayer?.color);
          const rollerDisplayName = rollerEntry
            ? getDisplayNameForColor(rollerName, rollerColor)
            : rollerName || "Player";
          const rollMsg = `${rollerDisplayName} rolled ${normalizedGame.lastDiceValue}`;
          if (rollerEntry?.isAI) {
            showGameplayEvent(rollMsg, "roll", rollerColor, false);
          }
          pushAction(rollMsg, "roll", undefined, rollerColor);
        }

        const eventMessages: string[] = [];

        // Random event if present
        if (currentPlayer?.isAI && normalizedGame.lastRandomEvent) {
          const eventDesc =
            typeof normalizedGame.lastRandomEvent === "string"
              ? normalizedGame.lastRandomEvent
              : (normalizedGame.lastRandomEvent as { description?: string } | undefined)?.description ||
                "Random event occurred";
          eventMessages.push(eventDesc);
          pushAction(eventDesc, "move", undefined, normalizeColor(currentPlayer.color));
        }

        // Detect piece moves by comparing previous snapshot pieces with the new snapshot
        // Iterate all pieces so moves from any AI/player are detected (handles multiple AIs)
        if (lastSnapshot && Array.isArray(lastSnapshot.players) && Array.isArray(normalizedGame.players)) {
          const prevPieces = getPiecesFromSnapshot(lastSnapshot);
          const newPieces = getPiecesFromSnapshot(normalizedGame);

          // Index previous pieces by color+pieceId for quick lookup
          const prevIndex = new Map<string, ReturnType<typeof getPiecesFromSnapshot>[0]>();
          for (const pp of prevPieces) {
            prevIndex.set(`${pp.color}::${pp.pieceId}`, pp as any);
          }

          for (const np of newPieces) {
            const key = `${np.color}::${np.pieceId}`;
            const pp = prevIndex.get(key);
            if (pp && pp.tileId !== np.tileId) {
              const wasCapturedBackToBase = !isPieceInBase(pp) && isPieceInBase(np);
              if (wasCapturedBackToBase) {
                continue;
              }

              // Determine player name: prefer explicit playerName, otherwise try to find by color
              const playerColor = normalizeColor(np.color);
              let playerName = String(np.playerName ?? np.color);
              if (!np.playerName) {
                const playerEntry = normalizedGame.players?.find(p => normalizeColor(p.color) === playerColor);
                if (playerEntry) playerName = playerEntry.name;
              }

              const playerDisplayName = getDisplayNameForColor(playerName, playerColor);
              const moveMsg = `${playerDisplayName} moved a piece`;
              eventMessages.push(moveMsg);
              pushAction(moveMsg, "move", undefined, playerColor);
            }
          }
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

        if (!areGameSnapshotsEqual(backendSnapshotRef.current, normalizedGame)) {
          commitBackendSnapshot(normalizedGame);
        }
      }
    }, backendGameId);

    void Promise.resolve(joinGameRoom(
      backendGameId,
      localStorage.getItem("ludo-user") || "Player"
    )).then((response: any) => {
      if (response?.ok === false) {
        setConnectionError(response?.error?.message ?? "Realtime game join failed.");
      }
    });

    const unsubscribeEvents = subscribeToGameEvents((event) => {
      if (event?.type === "DICE_ROLLED") {
        showDiceValue(event?.diceValue);
      }

      const actionMessage = event?.actionMessage || event?.message;
      if (actionMessage) {
        const message = String(actionMessage);
        setStatusMessage(message);
        pushAction(
          message,
          getRealtimeActionType(event?.type),
          undefined,
          getRealtimeActionColor(event),
        );
      }
    }, backendGameId);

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
      if (eventTimeoutRef.current) {
        window.clearTimeout(eventTimeoutRef.current);
      }
      if (diceDisplayTimeoutRef.current) {
        window.clearTimeout(diceDisplayTimeoutRef.current);
      }
      if (diceRollIntervalRef.current) {
        window.clearInterval(diceRollIntervalRef.current);
      }
      if (diceRollTimeoutRef.current) {
        window.clearTimeout(diceRollTimeoutRef.current);
      }
      if (captureFlashTimeoutRef.current) {
        window.clearTimeout(captureFlashTimeoutRef.current);
      }
      if (moveAnimationTimeoutRef.current) {
        window.clearTimeout(moveAnimationTimeoutRef.current);
      }
      if (boardShakeTimeoutRef.current) {
        window.clearTimeout(boardShakeTimeoutRef.current);
      }
      if (eventVisualTimeoutRef.current) {
        window.clearTimeout(eventVisualTimeoutRef.current);
      }
    };
  }, [backendGameId]);

  const handleRollDice = async () => {
    if (!backendSnapshot || !backendGameId || isBusy) return;

    setIsBusy(true);
    setConnectionError("");

    try {
      const actionSnapshot = await syncLatestGameSnapshot();
      const actionPlayer = getCurrentPlayerEntry(actionSnapshot, true);
      const actionPlayerColor = actionPlayer ? normalizeColor(actionPlayer.color) : currentPlayer?.color;

      if (!actionSnapshot) {
        setStatusMessage("Game state is still loading.");
        return;
      }

      if (actionSnapshot.isGameOver) {
        setStatusMessage("The game is already over.");
        return;
      }

      if (actionPlayer?.isAI) {
        showGameplayEvent(
          `${actionSnapshot.currentPlayerName} is playing. Please wait for the AI turn.`,
          "roll",
          actionPlayerColor,
          false
        );
        return;
      }

      if (!canActForSnapshot(actionSnapshot)) {
        setStatusMessage(`${actionSnapshot.currentPlayerName} is playing. Wait for your turn.`);
        playGameSound("error");
        return;
      }

      if (actionSnapshot.lastDiceValue !== null) {
        setStatusMessage(
          "You already rolled. Move a highlighted piece. If no move is possible, the turn passes automatically."
        );
        playGameSound("error");
        return;
      }

      startDiceRollingPreview();
      const snapshot = await rollDice(
        backendGameId,
        actionSnapshot.currentPlayerName
      );

      const normalizedSnapshot = normalizeGameSnapshot(snapshot, backendGameId, backendSnapshotRef.current);

      commitBackendSnapshot(normalizedSnapshot);
      showDiceValue(normalizedSnapshot.lastDiceValue);
      pushAction(
        `${normalizedSnapshot.currentPlayerName} rolled ${normalizedSnapshot.lastDiceValue}`,
        "roll",
        undefined,
        actionPlayerColor
      );

      if (normalizedSnapshot.lastDiceValue === 6) {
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
      if (!(await refreshGameStateAfterActionError(message))) {
        setStatusMessage(message);
      }
      clearDiceValue();
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleMovePiece = async (pieceId: number, pieceColor?: Color) => {
    if (!backendSnapshot || !backendGameId || isBusy) return;

    setIsBusy(true);
    setConnectionError("");

    try {
      const actionSnapshot = await syncLatestGameSnapshot();
      if (!actionSnapshot) {
        setStatusMessage("Game state is still loading.");
        return;
      }

      if (actionSnapshot.lastDiceValue === null) {
        setStatusMessage("Roll the dice first.");
        return;
      }

      if (!canActForSnapshot(actionSnapshot)) {
        setStatusMessage(`${actionSnapshot.currentPlayerName} is playing. Wait for your turn.`);
        playGameSound("error");
        return;
      }

      const oldPlayerName = actionSnapshot.currentPlayerName;
      const oldDiceValue = actionSnapshot.lastDiceValue;

      const result = await movePiece(backendGameId, {
        currentPlayerTurn: actionSnapshot.currentPlayerName,
        diceValue: actionSnapshot.lastDiceValue,
        pieceId,
        playerName: actionSnapshot.currentPlayerName,
      });

      if (!result.valid) {
        setStatusMessage(
          `${result.reason || "Invalid move."} Try another highlighted piece or press Skip Turn if no move is possible.`
        );
        playGameSound("error");
        return;
      }

      let nextSnapshot: GameSnapshot;

      if (result.snapshot) {
        nextSnapshot = normalizeGameSnapshot(result.snapshot, backendGameId, backendSnapshotRef.current);
      } else {
        nextSnapshot = normalizeGameSnapshot(await getGame(backendGameId), backendGameId, backendSnapshotRef.current);
      }

      commitBackendSnapshot(nextSnapshot);

      const movedPieceKey = `${pieceColor ?? currentPlayer?.color ?? "red"}-${pieceId}`;
      setActiveMovePiece(movedPieceKey);
      if (moveAnimationTimeoutRef.current) {
        window.clearTimeout(moveAnimationTimeoutRef.current);
      }
      moveAnimationTimeoutRef.current = window.setTimeout(() => {
        setActiveMovePiece(null);
      }, 1400);

      const destinationCell =
        (result.delta as { movedFigure?: { toTileId?: string; currentTileId?: string } } | undefined)
          ?.movedFigure?.toTileId ??
        (result.delta as { movedFigure?: { toTileId?: string; currentTileId?: string } } | undefined)
          ?.movedFigure?.currentTileId ??
        null;
      const normalizedDestinationCell = normalizeTileToCell(destinationCell);

      if (result.delta?.capturedFigure) {
        setIsBoardShaking(true);
        if (boardShakeTimeoutRef.current) {
          window.clearTimeout(boardShakeTimeoutRef.current);
        }
        boardShakeTimeoutRef.current = window.setTimeout(() => {
          setIsBoardShaking(false);
          boardShakeTimeoutRef.current = null;
        }, 650);

        if (normalizedDestinationCell) {
          setCaptureFlashCell(normalizedDestinationCell);
          if (captureFlashTimeoutRef.current) {
            window.clearTimeout(captureFlashTimeoutRef.current);
          }
          captureFlashTimeoutRef.current = window.setTimeout(() => {
            setCaptureFlashCell(null);
          }, 1600);
        }
        pushAction(
          `${oldPlayerName} captured a piece!`,
          "capture",
          normalizedDestinationCell,
          pieceColor ?? currentPlayer?.color
        );
        playGameSound("capture");
        setStatusMessage("Captured a piece!");
        return;
      }

      if (result.delta?.movedFigure?.toTileId?.includes("FINISH")) {
        pushAction(
          `${oldPlayerName} reached the goal!`,
          "goal",
          normalizedDestinationCell,
          pieceColor ?? currentPlayer?.color
        );
        playGameSound("goal");
        setStatusMessage("Piece reached the goal!");
        return;
      }

      pushAction(
        `${oldPlayerName} moved a piece`,
        "move",
        normalizedDestinationCell,
        pieceColor ?? currentPlayer?.color
      );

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
      if (!(await refreshGameStateAfterActionError(message))) {
        setStatusMessage(message);
      }
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  const handleSkipMove = async (snapshotOverride?: GameSnapshot | null) => {
    if (!backendGameId || isBusy) return;

    setIsBusy(true);
    setConnectionError("");

    try {
      const snapshotToSkip = snapshotOverride ?? await syncLatestGameSnapshot();
      if (!snapshotToSkip) return;

      if (!canActForSnapshot(snapshotToSkip)) {
        setStatusMessage(`${snapshotToSkip.currentPlayerName} is playing. Wait for your turn.`);
        playGameSound("error");
        return;
      }

      const snapshot = await skipMove(
        backendGameId,
        snapshotToSkip.currentPlayerName
      );

      const normalizedSnapshot = normalizeGameSnapshot(snapshot, backendGameId, backendSnapshotRef.current);

      commitBackendSnapshot(normalizedSnapshot);
      pushAction(`${snapshotToSkip.currentPlayerName} skipped the turn`, "skip", undefined, currentPlayer?.color);
      setStatusMessage(`${normalizedSnapshot.currentPlayerName}'s turn. Roll dice.`);
      playGameSound("move");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Cannot skip — a valid move exists. You must move a piece.";

      setConnectionError(message);
      if (!(await refreshGameStateAfterActionError(message))) {
        setStatusMessage(message);
      }
      playGameSound("error");
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (!backendSnapshot || !backendGameId || isBusy) return;
    if (backendSnapshot.isGameOver) return;
    if (backendSnapshot.lastDiceValue === null) return;

    const currentIsAi = Boolean(getCurrentPlayerEntry(backendSnapshot, false)?.isAI);

    if (currentIsAi) return;

    if (movablePiecesForCurrentPlayer.length > 0) {
      autoSkipTurnRef.current = null;
      return;
    }

    const turnKey = `${backendGameId}-${backendSnapshot.currentPlayerName}-${backendSnapshot.lastDiceValue}`;
    if (autoSkipTurnRef.current === turnKey) return;

    autoSkipTurnRef.current = turnKey;
    showGameplayEvent(
      `${backendSnapshot.currentPlayerName} has no valid move. Passing the dice...`,
      "skip",
      currentPlayer?.color,
      false
    );

    const timeout = window.setTimeout(() => {
      (async () => {
        try {
          // Re-fetch authoritative state to avoid skipping due to transient client/server mismatch
          const serverState = await getGame(backendGameId);
          const serverNorm = normalizeGameSnapshot(serverState, backendGameId, backendSnapshotRef.current);
          // Commit the fresh snapshot so UI reflects any new moves
          commitBackendSnapshot(serverNorm);

          const samePendingTurn =
            namesMatch(serverNorm.currentPlayerName, backendSnapshot.currentPlayerName) &&
            serverNorm.lastDiceValue === backendSnapshot.lastDiceValue;

          if (!samePendingTurn) {
            autoSkipTurnRef.current = null;
            return;
          }

          const serverMovable = getMovablePiecesFromSnapshot(serverNorm);
          if (serverMovable.length === 0) {
            await handleSkipMove(serverNorm);
          } else {
            // If server shows valid moves, cancel the auto-skip and show a message
            showGameplayEvent(
              `${serverNorm.currentPlayerName} has a valid move. Auto-skip cancelled.`,
              "move",
              currentPlayer?.color,
              false
            );
          }
        } catch (e) {
          // On error, fall back to attempting skip (best-effort)
          autoSkipTurnRef.current = null;
          void handleSkipMove(backendSnapshotRef.current);
        }
      })();
    }, AUTO_SKIP_DELAY_MS);

    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    backendGameId,
    backendSnapshot?.currentPlayerName,
    backendSnapshot?.lastDiceValue,
    backendSnapshot?.isGameOver,
    isBusy,
    movablePiecesForCurrentPlayer.length,
  ]);

  // -----------------------
  // Client-side AI turn runner
  // -----------------------
  const aiRunningRef = useRef(false);
  const aiErrorCooldownRef = useRef<number | null>(null);

  async function runAiTurnsLoop() {
    if (aiRunningRef.current) return;
    if (!backendGameId) return;
    // respect cooldown after a failed AI server action
    if (aiErrorCooldownRef.current && Date.now() < aiErrorCooldownRef.current) return;

    aiRunningRef.current = true;

    try {
      let loopSnapshot = backendSnapshotRef.current;

      for (let actionCount = 0; actionCount < AI_MAX_ACTIONS_PER_LOOP; actionCount += 1) {
        if (!loopSnapshot || loopSnapshot.isGameOver) break;

        const aiPlayer = getCurrentPlayerEntry(loopSnapshot, false);
        if (!aiPlayer || !aiPlayer.isAI) break;

        const aiName = String(aiPlayer.name ?? loopSnapshot.currentPlayerName);
        const aiColor = normalizeColor(aiPlayer.color);
        const aiDisplayName = getDisplayNameForColor(aiName, aiColor);

        if (loopSnapshot.lastDiceValue === null) {
          showGameplayEvent(
            `${aiDisplayName} is thinking...`,
            "roll",
            aiColor,
            false
          );
          await wait(AI_THINKING_DELAY_MS);

          try {
            // Refetch immediately before rolling to ensure backend concurs it's this AI's turn.
            try {
              const serverState = await getGame(backendGameId);
              const serverSnap = normalizeGameSnapshot(serverState, backendGameId, loopSnapshot);
              if (serverSnap.currentPlayerName !== aiName) {
                // Backend not yet advanced to AI's turn — update local snapshot and skip this iteration.
                loopSnapshot = serverSnap;
                commitBackendSnapshot(loopSnapshot);
                continue;
              }
            } catch (e) {
              console.error("AI pre-roll refetch failed", e);
            }

            const rolled = await rollDice(backendGameId, aiName);
            loopSnapshot = normalizeGameSnapshot(rolled, backendGameId, loopSnapshot);
            commitBackendSnapshot(loopSnapshot);
            playGameSound("roll");
            const rollMsg = `${aiDisplayName} rolled ${loopSnapshot.lastDiceValue ?? "the dice"}`;
            showGameplayEvent(rollMsg, "roll", aiColor);
            pushAction(rollMsg, "roll", undefined, aiColor);
          } catch (err) {
            console.error("AI roll failed", err);
            const message = err instanceof Error ? err.message : "AI roll failed.";
            showGameplayEvent(`${aiDisplayName} could not roll: ${message}`, "skip", aiColor, false);
            aiErrorCooldownRef.current = Date.now() + 5000;
            break;
          }

          await wait(AI_STEP_DELAY_MS);
        } else {
          showGameplayEvent(
            `${aiDisplayName} is choosing a move...`,
            "move",
            aiColor,
            false
          );
          await wait(AI_THINKING_DELAY_MS);
        }

        if (!loopSnapshot || loopSnapshot.isGameOver) break;

        // Refetch after roll so the AI uses the final backend state, not stale React state.
        try {
          const refetched = await getGame(backendGameId);
          loopSnapshot = normalizeGameSnapshot(refetched, backendGameId, loopSnapshot);
          commitBackendSnapshot(loopSnapshot);
        } catch (e) {
          console.error("Failed to refetch game after AI action", e);
        }

        const currentAiPlayer = getCurrentPlayerEntry(loopSnapshot, false);
        if (!currentAiPlayer || !currentAiPlayer.isAI) {
          continue;
        }

        if (loopSnapshot.lastDiceValue === null) {
          continue;
        }

        const movablePieces = getMovablePiecesFromSnapshot(loopSnapshot);

        if (movablePieces.length === 0) {
          try {
            showGameplayEvent(
              `${aiDisplayName} has no valid move. Turn skipped.`,
              "skip",
              aiColor
            );
            await wait(AI_STEP_DELAY_MS);

            const skipped = await skipMove(backendGameId, aiName);
            loopSnapshot = normalizeGameSnapshot(skipped, backendGameId, loopSnapshot);
            commitBackendSnapshot(loopSnapshot);
            playGameSound("move");
            const skipMsg = `${aiDisplayName} skipped the turn`;
            showGameplayEvent(skipMsg, "skip", aiColor);
            pushAction(skipMsg, "skip", undefined, aiColor);
            await wait(AI_RESULT_DELAY_MS);
            continue;
          } catch (err) {
            console.error("AI skip failed", err);
            const message = err instanceof Error ? err.message : "AI skip failed.";
            showGameplayEvent(`${aiDisplayName} could not skip: ${message}`, "skip", aiColor, false);
            aiErrorCooldownRef.current = Date.now() + 5000;
            break;
          }
        }

        let moved = false;
        let lastInvalidReason = "";

        for (const candidate of movablePieces) {
          try {
            const moveResult = await movePiece(backendGameId, {
              currentPlayerTurn: loopSnapshot.currentPlayerName,
              diceValue: loopSnapshot.lastDiceValue ?? 0,
              pieceId: candidate.pieceId,
              playerName: aiName,
            });

            if (moveResult.valid === false) {
              lastInvalidReason = moveResult.reason || "Invalid move.";
              continue;
            }

            const destinationCell =
              (moveResult.delta as { movedFigure?: { toTileId?: string; currentTileId?: string } } | undefined)
                ?.movedFigure?.toTileId ??
              (moveResult.delta as { movedFigure?: { toTileId?: string; currentTileId?: string } } | undefined)
                ?.movedFigure?.currentTileId ??
              null;
            const normalizedDestinationCell = normalizeTileToCell(destinationCell);

            if (moveResult.snapshot) {
              loopSnapshot = normalizeGameSnapshot(moveResult.snapshot, backendGameId, loopSnapshot);
            } else {
              const refetched = await getGame(backendGameId);
              loopSnapshot = normalizeGameSnapshot(refetched, backendGameId, loopSnapshot);
            }

            commitBackendSnapshot(loopSnapshot);

            const movedPieceKey = `${candidate.color}-${candidate.pieceId}`;
            setActiveMovePiece(movedPieceKey);
            if (moveAnimationTimeoutRef.current) {
              window.clearTimeout(moveAnimationTimeoutRef.current);
            }
            moveAnimationTimeoutRef.current = window.setTimeout(() => {
              setActiveMovePiece(null);
            }, 1400);

            if (moveResult.delta?.capturedFigure) {
              setIsBoardShaking(true);
              if (boardShakeTimeoutRef.current) {
                window.clearTimeout(boardShakeTimeoutRef.current);
              }
              boardShakeTimeoutRef.current = window.setTimeout(() => {
                setIsBoardShaking(false);
                boardShakeTimeoutRef.current = null;
              }, 650);

              if (normalizedDestinationCell) {
                setCaptureFlashCell(normalizedDestinationCell);
                if (captureFlashTimeoutRef.current) {
                  window.clearTimeout(captureFlashTimeoutRef.current);
                }
                captureFlashTimeoutRef.current = window.setTimeout(() => {
                  setCaptureFlashCell(null);
                }, 1600);
              }

              playGameSound("capture");
              const captureMsg = `${aiDisplayName} captured a piece!`;
              showGameplayEvent(captureMsg, "capture", aiColor);
              pushAction(captureMsg, "capture", normalizedDestinationCell ?? undefined, aiColor);
            } else if (moveResult.delta?.movedFigure?.toTileId?.includes("FINISH")) {
              playGameSound("goal");
              const goalMsg = `${aiDisplayName} reached the goal!`;
              showGameplayEvent(goalMsg, "goal", aiColor);
              pushAction(goalMsg, "goal", normalizedDestinationCell ?? undefined, aiColor);
            } else {
              playGameSound("move");
              const moveMsg = `${aiDisplayName} moved piece ${candidate.pieceId + 1}`;
              showGameplayEvent(moveMsg, "move", aiColor);
              pushAction(moveMsg, "move", normalizedDestinationCell ?? undefined, aiColor);
            }

            moved = true;
            await wait(AI_RESULT_DELAY_MS);
            break;
          } catch (err) {
            console.error("AI move failed", err);
            lastInvalidReason = err instanceof Error ? err.message : "AI move failed.";
          }
        }

        if (!moved) {
          try {
            showGameplayEvent(
              `${aiDisplayName} has no valid move${lastInvalidReason ? ` (${lastInvalidReason})` : ""}. Turn skipped.`,
              "skip",
              aiColor
            );
            await wait(AI_STEP_DELAY_MS);

            const skipped = await skipMove(backendGameId, aiName);
            loopSnapshot = normalizeGameSnapshot(skipped, backendGameId, loopSnapshot);
            commitBackendSnapshot(loopSnapshot);
            playGameSound("move");
            await wait(AI_RESULT_DELAY_MS);
          } catch (err) {
            console.error("AI fallback skip failed", err);
            const message = err instanceof Error ? err.message : "AI fallback skip failed.";
            showGameplayEvent(`${aiDisplayName} could not finish the turn: ${message}`, "skip", aiColor, false);
            aiErrorCooldownRef.current = Date.now() + 5000;
            break;
          }
        }
      }
    } finally {
      aiRunningRef.current = false;
    }
  }

  // Trigger AI loop whenever backend snapshot updates and it's an AI's turn
  useEffect(() => {
    if (!backendSnapshot || !backendGameId) return;
    const currentAiPlayer = getCurrentPlayerEntry(backendSnapshot, false);
    if (currentAiPlayer?.isAI) {
      showGameplayEvent(
        `${currentAiPlayer.name} is playing. Please wait for the AI turn.`,
        "roll",
        normalizeColor(currentAiPlayer.color),
        false
      );
    }

    if (CLIENT_SIDE_AI_ENABLED && currentAiPlayer?.isAI) {
      void runAiTurnsLoop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    backendSnapshot?.gameId,
    backendSnapshot?.currentPlayerName,
    backendSnapshot?.lastDiceValue,
    backendGameId,
  ]);

  const handleNewGame = async () => {
    if (!backendGameId || isBusy) return;

    setIsBusy(true);
    setConnectionError("");

    try {
      const restarted = await restartGame(backendGameId);
      commitBackendSnapshot(restarted);
      setBackendGameId(restarted.gameId);
      localStorage.setItem("game-id", restarted.gameId);
      localStorage.removeItem("game-status");
      localStorage.removeItem("finished-game-id");
      setStatusMessage("New game created.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Game restart failed.";
      setConnectionError(message);
      setStatusMessage(message);
    } finally {
      setIsBusy(false);
    }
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

    commitBackendSnapshot(finishedSnapshot as GameSnapshot);
    clearActiveGameSession({ keepFinishedGameId: true });
    localStorage.setItem("game-status", "finished");
    localStorage.setItem("finished-game-id", backendGameId || "");
    setStatusMessage("The game is over.");
  };

  const handleBackToLobby = () => {
    clearActiveGameSession();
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
            {piecesOnCell.map((piece, index) => {
              const eventVisual = getPieceEventVisual(piece);
              return (
                <Token
                  key={`${piece.color}-${piece.pieceId}`}
                  color={piece.color}
                  pieceId={piece.pieceId}
                  isMovable={canMovePiece(piece)}
                  isShielded={isPieceOnSafeCell(piece)}
                  isCurrentPlayerPiece={canMovePiece(piece)}
                  isAnimating={activeMovePiece === `${piece.color}-${piece.pieceId}`}
                  stackIndex={index}
                  eventType={eventVisual.type}
                  saveRoll={eventVisual.saveRoll}
                  onClick={() => handleMovePiece(piece.pieceId, piece.color)}
                />
              );
            })}
            {piecesOnCell.length > 1 && (
              <span className="cell-stack-badge">×{piecesOnCell.length}</span>
            )}
            {captureFlashCell === key && (
              <div className="capture-flash" aria-hidden="true">
                <span>⚔</span>
              </div>
            )}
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
    const isCurrent =
      namesMatch(backendSnapshot?.currentPlayerName, playerName) ||
      (currentPlayer ? currentPlayer.color === color : false);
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

          <div className="action-history-card side-panel-card">
            <div className="action-history-header">Recent actions</div>
            {recentEvent && (
              <div className="recent-action-notice">
                {recentEvent.message}
              </div>
            )}
            <ul>
              {actionHistory.length > 0 ? (
                actionHistory.map((entry) => (
                  <li key={entry.id}>
                    <span className={`action-dot action-${entry.type}`} />
                    <span>{entry.message}</span>
                  </li>
                ))
              ) : (
                <li className="action-history-empty">Waiting for the first move…</li>
              )}
            </ul>
          </div>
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

            <div className={`premium-board-frame ${isBoardShaking ? "board-shake" : ""}`}>
              <div className="premium-ludo-board">{cells}</div>
            </div>
          </section>

          <section className="dice-bottom-panel">
            <div className="compact-message">
              <span className="status-pill">LIVE</span>
              <strong>{shortStatusMessage}</strong>
            </div>

            <button
              className={`dice-display compact-dice clickable-dice dice-${
                currentPlayer?.color ?? "red"
              } ${isDiceRolling ? "rolling" : ""}`}
              type="button"
              disabled={!canRollDiceNow}
              onClick={handleRollDice}
              title={`Roll dice for ${currentPlayer?.name ?? "Player"}`}
              aria-label={`Roll dice for ${currentPlayer?.name ?? "Player"}`}
            >
              <DiceFace value={displayedDiceValue ?? backendSnapshot?.lastDiceValue} />
            </button>

            <div className="compact-level-center">
              <strong>L{selectedLevelNumber}</strong>
            </div>

            <button
              className="dice-button compact-button compact-skip-button"
              type="button"
              disabled={!canSkipMoveNow}
              onClick={() => void handleSkipMove()}
              title="Skip only if no valid move is possible"
              aria-label="Skip turn if no valid move is possible"
            >
              Skip Turn
            </button>
          </section>
        </section>

        <aside className="player-side player-side-right">
          {renderPlayerCard("blue")}
          {renderPlayerCard("yellow")}

          <div className="game-controls-card side-panel-card">
            <div className="game-controls-title">Game controls</div>
            <button
              className="dice-button side-control-button new-game-button"
              type="button"
              disabled={isBusy}
              onClick={handleNewGame}
            >
              New Game
            </button>

            <button
              className="dice-button side-control-button back-lobby-button"
              type="button"
              onClick={handleBackToLobby}
            >
              Back to Lobby
            </button>

            <button
              className="dice-button side-control-button end-game-button"
              type="button"
              disabled={!backendSnapshot}
              onClick={handleEndGame}
            >
              End Game
            </button>
          </div>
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

/* =========================================
   FILE: src/game/ludoRules.ts
   BASIC + EXTENDED LUDO RULE SYSTEM
   Based on your PDF rules
========================================= */

export type PlayerColor = "red" | "green" | "yellow" | "blue";

export interface Piece {
  id: number;
  player: PlayerColor;
  position: number; // -1 = B field (base), 0 = A field (start), 1+ board path
  inHome: boolean;
  completed: boolean;
}
export interface PlayerState {
  color: PlayerColor;
  pieces: Piece[];
  score: number;
  xp: number;
  consecutiveSixes: number;
}

export interface GameSettings {
  noSafeSpaces: boolean;
  friendlyFire: boolean;
  restrictedMovement: boolean;
  randomEvents: boolean;
}

export interface GameState {
  players: PlayerState[];
  currentPlayerIndex: number;
  diceValue: number | null;
  winner: PlayerColor | null;
  settings: GameSettings;
  movedPieceIdsThisTurn: Partial<Record<PlayerColor, number[]>>;
}

/* =========================================
   CONSTANTS
========================================= */

export const SAFE_SPACES = [0, 8, 13, 21, 26, 34, 39, 47];

export const BOARD_SIZE = 52;
export const HOME_ENTRY = 51;
export const HOME_COLUMN_SIZE = 6;

/* =========================================
   CREATE GAME
========================================= */

export function createNewGame(
  playerCountOrSettings: number | Partial<GameSettings> = 4,
  settings?: Partial<GameSettings>
): GameState {
  const playerCount =
    typeof playerCountOrSettings === "number" ? playerCountOrSettings : 4;

  const gameSettings =
    typeof playerCountOrSettings === "number" ? settings : playerCountOrSettings;

  const safePlayerCount = Math.min(4, Math.max(2, playerCount));

  const colorsByPlayerCount: Record<number, PlayerColor[]> = {
    2: ["red", "yellow"],
    3: ["red", "green", "yellow"],
    4: ["red", "green", "yellow", "blue"],
  };

  const colors = colorsByPlayerCount[safePlayerCount];

  return {
    players: colors.map((color) => ({
      color,
      score: 0,
      xp: 0,
      consecutiveSixes: 0,
      pieces: Array.from({ length: 4 }, (_, i) => ({
        id: i,
        player: color,
        position: -1,
        inHome: false,
        completed: false,
      })),
    })),
    currentPlayerIndex: 0,
    diceValue: null,
    winner: null,
    movedPieceIdsThisTurn: {},
    settings: {
      noSafeSpaces: false,
      friendlyFire: false,
      restrictedMovement: false,
      randomEvents: false,
      ...gameSettings,
    },
  };
}

/* =========================================
   DICE
========================================= */

export function rollDice(): number {
  return Math.floor(Math.random() * 6) + 1;
}

export function moveSelectedPiece(game: GameState, pieceId: number): GameState {
  if (game.winner) return game;
  if (game.diceValue === null) return game;

  const newGame: GameState = structuredClone(game);

  const player = newGame.players[newGame.currentPlayerIndex];
  const dice = newGame.diceValue;
  const piece = player.pieces.find((p) => p.id === pieceId);

  if (!piece) return newGame;

  if (piece.position === -1) {
    if (dice !== 6) {
      nextPlayer(newGame);
      newGame.diceValue = null;
      return newGame;
    }

    const ownPiecesOnStart = player.pieces.filter(
      (p) => p.position === 0
    ).length;

    if (ownPiecesOnStart >= 2) {
      return newGame;
    }

    piece.position = 0;
    newGame.diceValue = null;
    return newGame;
  }

  const targetPosition = piece.position + dice;
  if (isRestrictedPieceAlreadyMoved(newGame, player.color, piece.id)) {
    return newGame;
  }

  if (targetPosition > BOARD_SIZE + HOME_COLUMN_SIZE) {
    if (dice !== 6) {
      nextPlayer(newGame);
    }

    newGame.diceValue = null;
    return newGame;
  }

  piece.position = targetPosition;
  markRestrictedPieceMoved(newGame, player.color, piece.id);

  captureEnemy(newGame, player.color, piece);

  if (dice !== 6) {
    nextPlayer(newGame);
  }

  newGame.diceValue = null;
  return newGame;
}
/* =========================================
   MAIN TURN
========================================= */

export function playTurn(
  game: GameState,
  pieceId: number
): GameState {
  if (game.winner) return game;

  const player = game.players[game.currentPlayerIndex];
  const dice = rollDice();

  game.diceValue = dice;

  // Track 3x six rule
  if (dice === 6) {
    player.consecutiveSixes += 1;
  } else {
    player.consecutiveSixes = 0;
  }

  // Three sixes = reset moved piece
  if (player.consecutiveSixes >= 3) {
    const piece = player.pieces[pieceId];
    piece.position = -1;
    player.consecutiveSixes = 0;
    nextPlayer(game);
    return game;
  }

  const piece = player.pieces[pieceId];

  // Piece in base -> needs 6
  if (piece.position === -1) {
    if (dice === 6) {
      const startBlocked = countPiecesOnTile(player, 0) >= 2;

      if (!startBlocked) {
        piece.position = 0;
      }
    }

    if (dice !== 6) {
      nextPlayer(game);
    }

    return game;
  }

  // Normal move
  if (isRestrictedPieceAlreadyMoved(game, player.color, piece.id)) {
    return game;
  }

  const targetPosition = piece.position + dice;

  // Exact home rule
  if (targetPosition > BOARD_SIZE + HOME_COLUMN_SIZE) {
    nextPlayer(game);
    return game;
  }

  piece.position = targetPosition;
  markRestrictedPieceMoved(game, player.color, piece.id);

  // Piece reached final home
  if (piece.position === BOARD_SIZE + HOME_COLUMN_SIZE) {
    piece.completed = true;
    piece.inHome = true;

    player.score += 30;
    player.xp += 20;
  }

  // Capture logic
  captureEnemy(game, player.color, piece);

  // Win check
  if (player.pieces.every((p) => p.completed)) {
    game.winner = player.color;
    player.score += 100;
  }

  // Extra turn if 6
  if (dice !== 6) {
    nextPlayer(game);
  }

  return game;
}

/* =========================================
   CAPTURE SYSTEM
========================================= */

function captureEnemy(
  game: GameState,
  currentColor: PlayerColor,
  movedPiece: Piece
) {
  const safeDisabled = game.settings.noSafeSpaces;
  const friendlyFire = game.settings.friendlyFire;

  for (const player of game.players) {
    for (const enemyPiece of player.pieces) {
      if (enemyPiece.id === movedPiece.id && player.color === currentColor) continue;

      // Friendly fire disabled
      if (!friendlyFire && player.color === currentColor) continue;

      if (
        enemyPiece.position === movedPiece.position &&
        enemyPiece.position >= 0 &&
        !enemyPiece.inHome
      ) {
        const isSafe = SAFE_SPACES.includes(enemyPiece.position);

        if (!safeDisabled && isSafe) continue;

        enemyPiece.position = -1;
        enemyPiece.inHome = false;
        enemyPiece.completed = false;

        const currentPlayer = game.players.find(
          (p) => p.color === currentColor
        );

        if (currentPlayer) {
          currentPlayer.score += 50;
          currentPlayer.xp += 30;
        }
      }
    }
  }
}
/* =========================================
   TILE LIMIT / BARRIER
========================================= */

function countPiecesOnTile(player: PlayerState, tile: number): number {
  return player.pieces.filter((p) => p.position === tile).length;
}

/* =========================================
   TURN SWITCH
========================================= */

function nextPlayer(game: GameState) {
  const currentPlayer = game.players[game.currentPlayerIndex];
  if (currentPlayer) {
    game.movedPieceIdsThisTurn[currentPlayer.color] = [];
  }
  game.currentPlayerIndex =
    (game.currentPlayerIndex + 1) % game.players.length;
}

function isRestrictedPieceAlreadyMoved(
  game: GameState,
  playerColor: PlayerColor,
  pieceId: number
): boolean {
  if (!game.settings.restrictedMovement) return false;
  return game.movedPieceIdsThisTurn[playerColor]?.includes(pieceId) ?? false;
}

function markRestrictedPieceMoved(
  game: GameState,
  playerColor: PlayerColor,
  pieceId: number
) {
  if (!game.settings.restrictedMovement) return;
  const movedPieces = game.movedPieceIdsThisTurn[playerColor] ?? [];
  if (!movedPieces.includes(pieceId)) {
    game.movedPieceIdsThisTurn[playerColor] = [...movedPieces, pieceId];
  }
}

/* =========================================
   LEVEL PRESETS
========================================= */

export function getLevelSettings(level: number): GameSettings {
  switch (level) {
    case 1:
      return {
        noSafeSpaces: false,
        friendlyFire: false,
        restrictedMovement: false,
        randomEvents: true,
      };

    case 2:
      return {
        noSafeSpaces: true,
        friendlyFire: false,
        restrictedMovement: false,
        randomEvents: true,
      };

    case 3:
      return {
        noSafeSpaces: true,
        friendlyFire: true,
        restrictedMovement: false,
        randomEvents: true,
      };

    case 4:
      return {
        noSafeSpaces: true,
        friendlyFire: true,
        restrictedMovement: true,
        randomEvents: true,
      };

    default:
      return {
        noSafeSpaces: false,
        friendlyFire: false,
        restrictedMovement: false,
        randomEvents: false,
      };
  }
}

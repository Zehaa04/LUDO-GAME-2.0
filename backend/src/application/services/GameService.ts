import { randomUUID } from "crypto";

import { GameEngine, type GameSnapshot } from "@core/models/GameEngine";
import type { MoveRequest, MoveResponse } from "@core/models/Move";
import { PlayerColor } from "@core/models/types";

import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { IGameEventRepository } from "../../ports/IGameEventRepository";
import { IEventPublisher } from "../../ports/IEventPublisher";

type Level = 0 | 1 | 2 | 3 | 4;

/*
  WICHTIG:
  Diese Reihenfolge muss zum Core passen.

  Fox    -> Red
  Owl    -> Blue
  Turtle -> Green
  Rabbit -> Yellow
*/
const DEFAULT_PLAYER_NAMES = ["Fox", "Owl", "Turtle", "Rabbit"];

const diceService = {
  async roll() {
    return Math.floor(Math.random() * 6) + 1;
  },
};

const noopCoreGameRepository = {
  async saveInitialState() {},
  async saveStateAfterRoll() {},
  async saveStateAfterMove() {},
  async saveGame() {},
  async getGame() {
    return null;
  },
  async updateGame() {},
} as any;

function normalizePlayers(
  playerNamesInput: string[] = DEFAULT_PLAYER_NAMES,
  numOfAiPlayersInput = 0
) {
  let playerNames = playerNamesInput
    .map((name) => String(name).trim())
    .filter(Boolean);

  if (playerNames.length === 0) {
    playerNames = [...DEFAULT_PLAYER_NAMES];
  }

  while (playerNames.length < 4) {
    const nextName = DEFAULT_PLAYER_NAMES[playerNames.length];
    playerNames.push(nextName);
  }

  playerNames = playerNames.slice(0, 4);

  return {
    playerNames,
    numOfAiPlayers: Math.max(
      0,
      Math.min(4 - playerNames.length, Number(numOfAiPlayersInput || 0))
    ),
  };
}

function createLevelConfig(
  level: Level,
  playerNames: string[],
  numOfAiPlayers: number
) {
  return {
    noSafeSpace: false,
    friendlyFire: level >= 2,
    restrictedMovements: level >= 3,
    randomEvents: level >= 4,
    playerNames,
    numOfAiPlayers,

    /*
      NICHT ändern:
      playerNames[0] = Fox    -> Red
      playerNames[1] = Owl    -> Blue
      playerNames[2] = Turtle -> Green
      playerNames[3] = Rabbit -> Yellow
    */
    playerColors: [
      PlayerColor.Red,
      PlayerColor.Blue,
      PlayerColor.Green,
      PlayerColor.Yellow,
    ],
  };
}

export class GameService {
  private engines = new Map<string, GameEngine>();
  private gameLevels = new Map<string, Level>();

  constructor(
    private gameRepository: IGameManagementRepository,
    private eventRepository: IGameEventRepository,
    private eventPublisher: IEventPublisher
  ) {}

  async getAllGames(level?: number): Promise<GameSnapshot[]> {
    const snapshots = Array.from(this.engines.entries()).map(
      ([gameId, engine]) => ({
        gameId,
        snapshot: engine.getSnapshot(),
      })
    );

    if (level === undefined) {
      return snapshots.map((entry) => entry.snapshot);
    }

    return snapshots
      .filter((entry) => this.gameLevels.get(entry.gameId) === level)
      .map((entry) => entry.snapshot);
  }

  async getGameById(id: string): Promise<GameSnapshot | null> {
    const engine = this.engines.get(id);

    if (!engine) {
      return null;
    }

    return engine.getSnapshot();
  }

  async createGame(
    level: Level = 0,
    playerNamesInput: string[] = DEFAULT_PLAYER_NAMES,
    numOfAiPlayersInput = 0
  ): Promise<GameSnapshot> {
    const { playerNames, numOfAiPlayers } = normalizePlayers(
      playerNamesInput,
      numOfAiPlayersInput
    );

    const gameId = randomUUID();

    const engine = new GameEngine(
      gameId,
      createLevelConfig(level, playerNames, numOfAiPlayers),
      diceService,
      noopCoreGameRepository,
      () => {}
    );

    this.engines.set(gameId, engine);
    this.gameLevels.set(gameId, level);

    return engine.getSnapshot();
  }

  async rollDice(gameId: string): Promise<GameSnapshot> {
    const engine = this.getEngineOrThrow(gameId);
    const snapshotBeforeRoll = engine.getSnapshot();

    /*
      WICHTIG:
      Ein Spieler darf nur einmal würfeln.
      Wenn lastDiceValue noch gesetzt ist, wurde bereits gewürfelt.
      Dann muss zuerst eine Figur bewegt werden oder Next Turn gedrückt werden.
    */
    if (snapshotBeforeRoll.lastDiceValue !== null) {
      throw new Error(
        "You already rolled. Move a piece first or press Next Turn if no move is possible."
      );
    }

    await engine.rollDice(snapshotBeforeRoll.currentPlayerName);

    return engine.getSnapshot();
  }

  async movePiece(
    gameId: string,
    request: MoveRequest
  ): Promise<MoveResponse> {
    const engine = this.getEngineOrThrow(gameId);

    const result = await engine.handleMoveRequest(request);

    return result;
  }

  async skipMove(gameId: string): Promise<GameSnapshot> {
    const engine = this.getEngineOrThrow(gameId);
    const snapshot = engine.getSnapshot();

    return engine.skipMove(snapshot.currentPlayerName);
  }

  private getEngineOrThrow(gameId: string): GameEngine {
    const engine = this.engines.get(gameId);

    if (!engine) {
      throw new Error(`Game not found: ${gameId}`);
    }

    return engine;
  }
}

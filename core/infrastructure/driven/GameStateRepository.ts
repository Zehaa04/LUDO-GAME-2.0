import { IGameRepository } from "../../ports/IGameRepository";
import { GameSnapshot }    from "../../models/GameEngine";
import { PlayerScore }     from "../../models/ScoreCalculator";
import { GameFormat, Mode, PlayerColor } from "../../models/types";

const prismaGameFormatMap: Record<string, string> = {
  [GameFormat.Individual]: "Individual",
  [GameFormat.OneVOne]: "OneVOne",
  [GameFormat.OneVTeam]: "OneVTeam",
  [GameFormat.TeamVTeam]: "TeamVTeam",
  [GameFormat.OneVAI]: "OneVAI",
  [GameFormat.OneVAITeam]: "OneVAITeam",
  [GameFormat.TeamVAITeam]: "TeamVAITeam",
};

const prismaModeMap: Record<string, string> = {
  [Mode.Online]: "Online",
  [Mode.Offline]: "Offline",
};

const prismaPlayedAsMap: Record<string, string> = {
  [PlayerColor.Red]: "Red",
  [PlayerColor.Blue]: "Blue",
  [PlayerColor.Green]: "Green",
  [PlayerColor.Yellow]: "Yellow",
  [PlayerColor.Alien]: "Alien",
  [PlayerColor.Magician]: "Magician",
  [PlayerColor.Robot]: "Robot",
  [PlayerColor.Ghost]: "Ghost",
  [PlayerColor.Fox]: "Fox",
  [PlayerColor.Hare]: "Hare",
  [PlayerColor.Owl]: "Owl",
  [PlayerColor.Tortoise]: "Tortoise",
};

function normalizeGameFormat(value: string): string {
  if (prismaGameFormatMap[value]) return prismaGameFormatMap[value];
  return value;
}

function normalizeMode(value: string): string {
  if (prismaModeMap[value]) return prismaModeMap[value];
  return value;
}

function normalizePlayedAs(value: string): string {
  if (prismaPlayedAsMap[value]) return prismaPlayedAsMap[value];
  return value;
}

// Two separate PrismaClients — one per DB container
// Both are injected — never instantiated inside this class
export class GameStateRepository implements IGameRepository {

  constructor(
    private readonly mainDb:      any, // PrismaClient for ludo_main schema
    private readonly gameStateDb: any, // PrismaClient for ludo_game schema
  ) {}

  // -----------------------------------------------------------------------
  // Called once after GameEngine initializes
  // Writes to BOTH databases:
  //   mainDb      → creates the game record (metadata)
  //   gameStateDb → writes serial_no 0 as the initial state
  // -----------------------------------------------------------------------
  async saveInitialState(
    snapshot:    GameSnapshot,
    gameFormat:  string,
    level:       number,
    mode:        string,
  ): Promise<void> {

    const prismaGameFormat = normalizeGameFormat(gameFormat);
    const prismaMode = normalizeMode(mode);

    // Write game metadata to the less-accessed DB
    await this.mainDb.game.create({
      data: {
        id:             snapshot.gameId,
        initialState:   snapshot,
        gameFormat:     prismaGameFormat,
        gameStatus:     "InProgress",
        level:          level,
        mode:           prismaMode,
        players: {
          create: snapshot.players.map(player => ({
            player: {
              connectOrCreate: {
                where: { nickname: player.name },
                create: { nickname: player.name },
              },
            },
            playedAs:  normalizePlayedAs(player.color),
            gameScore: 0,
            gameXp:    0,
            won:       false,
          })),
        },
      },
    });

    // Write serial_no 0 as the first state entry to the high-frequency DB
    await this.gameStateDb.gameState.create({
      data: {
        gameId:    snapshot.gameId,
        serialNo:  0,
        gameState: snapshot,
      },
    });
  }

  // -----------------------------------------------------------------------
  // Called after every dice roll and every move
  // Always inserts a NEW row — serial_no increments each time
  // Never updates existing rows — this is an append-only event log
  // -----------------------------------------------------------------------
  async saveStateAfterRoll(snapshot: GameSnapshot): Promise<void> {
    await this.appendState(snapshot);
  }

  async saveStateAfterMove(snapshot: GameSnapshot): Promise<void> {
    await this.appendState(snapshot);
  }

  // -----------------------------------------------------------------------
  // Called by Game.endGame()
  // Updates the game record in the less-accessed DB only
  // -----------------------------------------------------------------------
  async markGameEnded(
  gameId:      string,
  durationMs:  bigint,
  finalScores: PlayerScore[],
): Promise<void> {

  const durationSeconds = Math.floor(Number(durationMs) / 1000);

  // --- Update game status and duration in ludo_main ---
  await this.mainDb.game.update({
    where: { id: gameId },
    data: {
      gameStatus:      "Completed",
      durationSeconds: durationSeconds,
    },
  });

  const winner = finalScores.reduce(
    (best, current) => current.score > best.score ? current : best,
    finalScores[0],
  );

  // --- Save final score and XP per player to PlayerGame table ---
  await Promise.all(
    finalScores.map(playerScore =>
      this.mainDb.playerGame.updateMany({
        where: {
          gameId,
          player: { nickname: playerScore.playerName },
        },
        data: {
          gameScore: playerScore.score,
          gameXp:    playerScore.xp,
          won:       playerScore.playerName === winner.playerName,
        },
      })
    )
  );

  // --- Update cumulative StatsPlayer — add this game's score/xp to running total ---
  await Promise.all(
    finalScores.map(playerScore =>
      this.mainDb.$executeRaw`
        UPDATE stats_player
        SET 
          score      = score + ${playerScore.score},
          xp         = xp + ${playerScore.xp},
          updated_at = NOW()
        WHERE player_id = (
          SELECT id FROM player WHERE nickname = ${playerScore.playerName}
        )
      `
    )
  );
}

  // -----------------------------------------------------------------------
  // Called on reconnect / refresh
  // Fetches the LATEST row by highest serial_no for this gameId
  // -----------------------------------------------------------------------
  async loadLatestState(gameId: string): Promise<GameSnapshot | null> {
    const record = await this.gameStateDb.gameState.findFirst({
      where:   { gameId: gameId },
      orderBy: { serialNo: "desc" },  // highest serial_no = latest state
    });

    if (!record) return null;

    // JSONB comes back as a plain object — cast directly
    return record.gameState as GameSnapshot;
  }

  // =========================================================================
  // PRIVATE
  // =========================================================================

  // Fetches current highest serial_no for this game, then inserts +1
  private async appendState(snapshot: GameSnapshot): Promise<void> {
    const latest = await this.gameStateDb.gameState.findFirst({
      where:   { gameId: snapshot.gameId },
      orderBy: { serialNo: "desc" },
      select:  { serialNo: true },
    });

    const nextSerialNo = latest ? latest.serialNo + 1 : 1;

    await this.gameStateDb.gameState.create({
      data: {
        gameId:    snapshot.gameId,
        serialNo:  nextSerialNo,
        gameState: snapshot,
      },
    });
  }
}
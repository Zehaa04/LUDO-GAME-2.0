// backend/src/adapters/out/repositories/LeaderboardRepository.ts

import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import {
  GlobalLeaderboardResult,
  ILeaderboardRepository,
  LeaderboardEntry,
} from "../../../ports/ILeaderboardRepository";

interface RankedPlayerRow {
  rank: string;
  player_id: string;
  nickname: string;
  total_xp: string;
  total_score: string;
}

interface LeaderboardEntryInternal {
  rank: number;
  playerId: string;
  nickname: string;
  xp: number;
  score: number;
}

export class LeaderboardRepository implements ILeaderboardRepository {
  constructor(private readonly prisma: MainPrismaClient) {}

  async getGlobalLeaderboard(
    requestingPlayerNickname: string | null
  ): Promise<GlobalLeaderboardResult> {
    const db = this.prisma as any;

    if (!requestingPlayerNickname) {
        const rows = (await db.$queryRawUnsafe(
          `
          WITH aggregated AS (
            SELECT
              s.player_id,
              p.nickname,
              SUM(s.xp)    AS total_xp,
              SUM(s.score) AS total_score
            FROM stats_player s
            INNER JOIN player p ON p.id = s.player_id
            GROUP BY s.player_id, p.nickname
          ),
          ranked AS (
            SELECT
              RANK() OVER (
                ORDER BY total_xp DESC, total_score DESC, nickname ASC
              ) AS rank,
              player_id,
              nickname,
              total_xp,
              total_score
            FROM aggregated
          )
          SELECT rank, player_id, nickname, total_xp, total_score
          FROM ranked
          WHERE rank <= 5
          ORDER BY rank ASC
          `
        )) as RankedPlayerRow[];

        return {
          top5: rows.map((row) => this.stripPlayerId(this.mapRow(row))),
          requestingPlayer: null,
        };
    }

    try {
      const rows = (await db.$queryRawUnsafe(
        `
        WITH aggregated AS (
          SELECT
            s.player_id,
            p.nickname,
            SUM(s.xp)    AS total_xp,
            SUM(s.score) AS total_score
          FROM stats_player s
          INNER JOIN player p ON p.id = s.player_id
          GROUP BY s.player_id, p.nickname
        ),
        ranked AS (
          SELECT
            RANK() OVER (
              ORDER BY total_xp DESC, total_score DESC, nickname ASC
            ) AS rank,
            player_id,
            nickname,
            total_xp,
            total_score
          FROM aggregated
        )
        SELECT rank, player_id, nickname, total_xp, total_score
        FROM ranked
        WHERE rank <= 5
           OR nickname = $1
        ORDER BY rank ASC
        `,
        requestingPlayerNickname
      )) as RankedPlayerRow[];

      const top5: LeaderboardEntry[] = [];
      let requestingPlayer: LeaderboardEntryInternal | null = null;
      let requestingPlayerIntop5 = false;

      for (const row of rows) {
        const entry: LeaderboardEntryInternal = this.mapRow(row);

        if (entry.rank <= 5) {
          top5.push(this.stripPlayerId(entry));
        }

        if (row.nickname === requestingPlayerNickname) {
          requestingPlayer = entry;
          if (entry.rank <= 5) {
            requestingPlayerIntop5 = true;
          }
        }
      }

      return {
        top5,
        requestingPlayer: requestingPlayerIntop5
          ? null
          : requestingPlayer
          ? this.stripPlayerId(requestingPlayer)
          : null,
      };
    } catch (e) {
      console.error("[LeaderboardRepository] authenticated query error:", e);
      throw e;
    }
  }

  private mapRow(row: RankedPlayerRow): LeaderboardEntryInternal {
    return {
      rank: parseInt(row.rank, 10),
      playerId: row.player_id,
      nickname: row.nickname,
      xp: parseInt(row.total_xp, 10),
      score: parseInt(row.total_score, 10),
    };
  }

  private stripPlayerId(entry: LeaderboardEntryInternal): LeaderboardEntry {
    const { playerId, ...publicEntry } = entry;
    return publicEntry;
  }
}
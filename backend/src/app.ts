import cors from "cors";
import express from "express";
// Optional: in Docker we pass env vars via compose; locally devs may use .env.
// If dotenv isn't installed in a given runtime image, don't fail startup.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("dotenv/config");
} catch {
  // ignore
}

import { dbAdapter } from "./dbAdapter";
import { checkJwt } from "./middleware/auth";
import { GameService } from "./application/services/GameService";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  const gameService = new GameService(dbAdapter);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "ludo-backend" });
  });

  app.get("/api/games", async (req, res) => {
    const rawLevel = req.query.level;
    let level: number | undefined;

    if (rawLevel !== undefined) {
      const parsedLevel = Number(rawLevel);
      if (!Number.isInteger(parsedLevel) || ![0, 1, 2, 3, 4].includes(parsedLevel)) {
        return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
      }
      level = parsedLevel;
    }

    const games = await gameService.getAllGames(level);
    res.json(games);
  });

  app.post("/api/games", async (req, res) => {
    const level = req.body.level !== undefined ? Number(req.body.level) : 0;

    if (!Number.isInteger(level) || ![0, 1, 2, 3, 4].includes(level)) {
      return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
    }

    const game = await gameService.createGame(level as 0 | 1 | 2 | 3 | 4);
    res.status(201).json(game);
  });

  app.get("/api/games/:id", async (req, res) => {
    const game = await gameService.getGameById(req.params.id);
    game ? res.json(game) : res.status(404).json({ error: "Not found" });
  });

  app.get("/protected", checkJwt, (_req, res) => {
    res.json({ message: "secured route works" });
  });

  return app;
}

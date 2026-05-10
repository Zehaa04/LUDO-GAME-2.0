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
import { GameService } from "./services/GameService";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  const gameService = new GameService(dbAdapter);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "ludo-backend" });
  });

  app.get("/api/games", async (_req, res) => {
    const games = await gameService.getAllGames();
    res.json(games);
  });

  app.post("/api/games", async (_req, res) => {
    const game = await gameService.createGame();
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

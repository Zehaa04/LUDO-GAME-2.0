import cors from "cors";
import express from "express";
import "dotenv/config";
import { dbAdapter } from "./dbAdapter";
import { GameService } from "./services/GameService";
import { checkJwt } from "./middleware/auth";

const app = express();
const port = Number(process.env.PORT) || 3000;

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

app.listen(port, () => {
  console.log(`Backend listening on :${port}`);
});

app.get("/protected", checkJwt, (req, res) => {
  res.json({ message: "secured route works" });
});
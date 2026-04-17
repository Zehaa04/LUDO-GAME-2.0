import cors from "cors";
import express from "express";
import { dbAdapter } from "./dbAdapter";
import { GameState } from "../../core/game.types";

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "ludo-backend" });
});

app.get("/api/games", async (_req, res) => {
  const games = await dbAdapter.getAllGames();
  res.json(games);
});

app.post("/api/games", async (req, res) => {
  const newGame: GameState = {
    id: Math.random().toString(36).substring(7),
    status: 'LOBBY',
    players: [],
    pawnPositions: {},
    currentTurn: 'RED'
  };
  await dbAdapter.saveGame(newGame);
  res.status(201).json(newGame);
});

app.get("/api/games/:id", async (req, res) => {
  const game = await dbAdapter.getGameById(req.params.id);
  game ? res.json(game) : res.status(404).json({ error: "Not found" });
});

app.listen(port, () => {
  console.log(`Backend listening on :${port}`);
});
import cors from "cors";
import express from "express";
//Prometheus-Metriken für Monitoring
import client from 'prom-client';

// Optional: in Docker we pass env vars via compose; locally devs may use .env.
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("dotenv/config");
} catch {
  // ignore
}

import { checkJwt } from "./middleware/auth";
import { GameService } from "./application/services/GameService";

// erstellen von Prometheus Registry
const register = new client.Registry();
client.collectDefaultMetrics({ register });

// Metrik für Requestdauer HTTP
const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
});
register.registerMetric(httpRequestDuration);

interface AppDependencies {
  gameService: GameService;
}

export function createApp({ gameService }: AppDependencies) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  // Middleware für Requestdauermessung
  app.use((req, res, next) => {
    const end = httpRequestDuration.startTimer();
    res.on('finish', () => {
      end({
        method: req.method,
        route: req.route?.path || req.path,
        status_code: res.statusCode,
      });
    });
    next();
  });

  // Metrikenendpoint für Prometheus  
  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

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
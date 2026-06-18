import cors from "cors";
import express from "express";
import client from 'prom-client';

try {
  require("dotenv/config");
} catch {
  // ignore
}

import { checkJwt } from "./middleware/auth";
import { GameService } from "./application/services/GameService";

const register = new client.Registry();
client.collectDefaultMetrics({ register });

// HTTP Request Duration
const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
});
register.registerMetric(httpRequestDuration);

// Request Count
const httpRequestCount = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code']
});
register.registerMetric(httpRequestCount);

// Error Count 
const httpErrorCount = new client.Counter({
  name: 'http_errors_total',
  help: 'Total number of HTTP errors (4xx + 5xx)',
  labelNames: ['method', 'route', 'status_code']
});
register.registerMetric(httpErrorCount);

// Gamemetrics
const gameCreatedCounter = new client.Counter({
  name: 'ludo_games_created_total',
  help: 'Total number of games created'
});
register.registerMetric(gameCreatedCounter);

const activeGamesGauge = new client.Gauge({
  name: 'ludo_games_active',
  help: 'Number of currently active games'
});
register.registerMetric(activeGamesGauge);

const lobbyGamesGauge = new client.Gauge({
  name: 'ludo_games_lobby',
  help: 'Number of games in lobby'
});
register.registerMetric(lobbyGamesGauge);

const finishedGamesGauge = new client.Gauge({
  name: 'ludo_games_finished',
  help: 'Number of finished games'
});
register.registerMetric(finishedGamesGauge);

// WebSocket Metrics
const wsConnectionsGauge = new client.Gauge({
  name: 'ludo_websocket_connections',
  help: 'Number of active WebSocket connections'
});
register.registerMetric(wsConnectionsGauge);

const wsMessagesCounter = new client.Counter({
  name: 'ludo_websocket_messages_total',
  help: 'Total number of WebSocket messages',
  labelNames: ['type']
});
register.registerMetric(wsMessagesCounter);

interface AppDependencies {
  gameService: GameService;
}

export function createApp({ gameService }: AppDependencies) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  //  Middlewaremetrics
  app.use((req, res, next) => {
    const end = httpRequestDuration.startTimer();
    res.on('finish', () => {
      const statusCode = res.statusCode;
      const labels = {
        method: req.method,
        route: req.route?.path || req.path,
        status_code: statusCode
      };

      end(labels);
      httpRequestCount.inc(labels);

      if (statusCode >= 400) {
        httpErrorCount.inc(labels);
      }
    });
    next();
  });

  // Metrics Endpoint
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

    const active = games.filter(g => g.status === 'ACTIVE').length;
    const lobby = games.filter(g => g.status === 'LOBBY').length;
    const finished = games.filter(g => g.status === 'FINISHED').length;

    activeGamesGauge.set(active);
    lobbyGamesGauge.set(lobby);
    finishedGamesGauge.set(finished);

    res.json(games);
  });

  app.post("/api/games", async (req, res) => {
    const level = req.body.level !== undefined ? Number(req.body.level) : 0;

    if (!Number.isInteger(level) || ![0, 1, 2, 3, 4].includes(level)) {
      return res.status(400).json({ error: "Invalid level. Must be 0, 1, 2, 3, or 4" });
    }

    const game = await gameService.createGame(level as 0 | 1 | 2 | 3 | 4);
    gameCreatedCounter.inc();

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
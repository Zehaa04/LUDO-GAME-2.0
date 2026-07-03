import request from "supertest";
import type { GameState } from "../../core/game.types";
import type { IGameManagementRepository } from "../src/ports/IGameManagementRepository";
import type { IGameEventRepository } from "../src/ports/IGameEventRepository";
import type { IEventPublisher } from "../src/ports/IEventPublisher";
import { GameService } from "../src/application/services/GameService";

const mockGames = new Map<string, GameState>();

jest.mock("../src/middleware/auth", () => {
  const keycloakUrl = process.env.KEYCLOAK_URL || "http://192.168.64.139:8080";
  const realm = process.env.KEYCLOAK_REALM || "isep-01";
  const expectedIssuer = process.env.KEYCLOAK_ISSUER || `${keycloakUrl}/realms/${realm}`;

  const decodePayload = (token: string) => {
    const parts = token.split(".");
    if (parts.length !== 3) {
      return null;
    }
    try {
      return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
      return null;
    }
  };

  const authenticate = (req: any, res: any, next: any, requireToken: boolean) => {
    const authHeader = req.headers?.authorization;

    if (!authHeader) {
      if (!requireToken) {
        req.auth = null;
        return next();
      }
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const token = authHeader.replace("Bearer ", "");

    if (token === "valid-test-token") {
      req.auth = { sub: "test-user", iss: expectedIssuer };
      return next();
    }

    const payload = decodePayload(token);
    if (!payload) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (payload.iss !== expectedIssuer) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (typeof payload.exp === "number" && payload.exp < Math.floor(Date.now() / 1000)) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    return res.status(401).json({ error: "Unauthorized" });
  };

  return {
    checkJwt: (req: any, res: any, next: any) => authenticate(req, res, next, false),
    requireAuth: (req: any, res: any, next: any) => authenticate(req, res, next, true),
  };
});

import { createApp } from "../src/app";

const currentTestIssuer = () => {
  const keycloakUrl = process.env.KEYCLOAK_URL || "http://192.168.64.139:8080";
  const realm = process.env.KEYCLOAK_REALM || "isep-01";
  return process.env.KEYCLOAK_ISSUER || `${keycloakUrl}/realms/${realm}`;
};

const testRepository: IGameManagementRepository = {
  getAllGamesByStatus: async (status, level) => {
    const games = Array.from(mockGames.values()).filter(game => game.status === status);
    return level === undefined ? games : games.filter(game => game.level === level);
  },
  getGameById: async (id: string) => mockGames.get(id) || null,
  saveGame: async (game: GameState) => {
    mockGames.set(game.id, game);
  },
  updateGame: async (game: GameState) => {
    mockGames.set(game.id, game);
  }
};

const toBase64Url = (obj: object) =>
  Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");

const buildUnsignedJwt = (payload: object) => {
  const header = { alg: "none", typ: "JWT" };
  return `${toBase64Url(header)}.${toBase64Url(payload)}.signature`;
};

const testEventRepository: IGameEventRepository = {
  saveEvent: async () => undefined,
  getEventsByGameId: async () => [],
  getAllEvents: async () => [],
};

const testEventPublisher: IEventPublisher = {
  publish: async () => undefined,
};

const buildMainDb = () => ({
  game: {
    create: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
  },
  playerGame: {
    updateMany: jest.fn().mockResolvedValue(undefined),
  },
});

const buildGameDb = () => ({
  gameState: {
    create: jest.fn().mockResolvedValue(undefined),
    aggregate: jest.fn().mockResolvedValue({ _max: { serialNo: 1 } }),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
  },
});

describe("Backend smoke / contract tests", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    mockGames.clear();
    app = createApp({
      gameService: new GameService(
        testRepository,
        testEventRepository,
        testEventPublisher,
        buildMainDb() as any,
        buildGameDb() as any,
      )
    });
  });

  it("GET /health returns ok status", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok" });
  });

  it("GET /api/games returns an array", async () => {
    const res = await request(app).get("/api/games");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it.each(["LOBBY", "ACTIVE", "FINISHED"] as const)(
    "GET /api/games?status=%s returns only games with the requested status",
    async (status) => {
      const fixtures: GameState[] = [
        {
          id: "lobby-game",
          status: "LOBBY",
          players: [],
          pawnPositions: {},
          currentTurn: "",
          level: 0,
        },
        {
          id: "active-game",
          status: "ACTIVE",
          players: ["Alice", "Bob"],
          pawnPositions: {},
          currentTurn: "Alice",
          level: 1,
        },
        {
          id: "finished-game",
          status: "FINISHED",
          players: ["Carol", "Denny"],
          pawnPositions: {},
          currentTurn: "Carol",
          level: 2,
        },
      ];
      fixtures.forEach(game => mockGames.set(game.id, game));

      const res = await request(app).get(`/api/games?status=${status}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({ status });
    },
  );

  it.each(["WAITING", "active", ""])(
    "GET /api/games rejects invalid status value %p",
    async (status) => {
      const res = await request(app).get(`/api/games?status=${status}`);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        error: "Invalid status. Must be LOBBY, ACTIVE, or FINISHED",
      });
    },
  );

  it("GET /api/games?level=<0..4> returns only matching levels", async () => {
    for (const level of [0, 1, 2, 3, 4]) {
      const created = await request(app).post("/api/games").send({ level });
      expect(created.status).toBe(201);
      expect(created.body.level).toBe(level);
    }

    for (const level of [0, 1, 2, 3, 4]) {
      const res = await request(app).get(`/api/games?level=${level}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(1);
      for (const game of res.body) {
        expect(game.level).toBe(level);
      }
    }
  });

  it("GET /api/games with valid level and no matching games returns []", async () => {
    const created = await request(app).post("/api/games").send({ level: 0 });
    expect(created.status).toBe(201);

    const res = await request(app).get("/api/games?level=4");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("GET /api/games rejects invalid query levels (including 2.5)", async () => {
    for (const invalidLevel of ["-1", "5", "abc", "2.5"]) {
      const res = await request(app).get(`/api/games?level=${invalidLevel}`);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: "Invalid level. Must be 0, 1, 2, 3, or 4",
      });
    }
  });

  it("POST /api/games rejects invalid body levels (including 2.5)", async () => {
    for (const invalidLevel of [-1, 5, "abc", 2.5]) {
      const res = await request(app).post("/api/games").send({ level: invalidLevel });
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        error: "Invalid level. Must be 0, 1, 2, 3, or 4",
      });
    }
  });

  it("POST /api/games without level defaults to level 0", async () => {
    const res = await request(app).post("/api/games");
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("id");
    expect(res.body).toHaveProperty("level", 0);
  });

  it("POST /api/games with explicit valid levels 0..4 persists matching level", async () => {
    for (const level of [0, 1, 2, 3, 4]) {
      const res = await request(app).post("/api/games").send({ level });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("id");
      expect(res.body).toHaveProperty("level", level);
    }
  });

  it("POST /api/games creates a game and is retrievable", async () => {
    const created = await request(app).post("/api/games");
    expect(created.status).toBe(201);
    expect(created.body).toHaveProperty("id");

    const gameId = String(created.body.id);
    const fetched = await request(app).get(`/api/games/${gameId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body).toHaveProperty("id", gameId);
  });

  it("GET /api/games/:id returns 404 for unknown id", async () => {
    const res = await request(app).get("/api/games/does-not-exist");
    expect(res.status).toBe(404);
  });

  it("GET /protected is unauthorized without token", async () => {
    const res = await request(app).get("/protected");
    expect(res.status).toBe(401);
  });

  it("GET /protected is accessible with test token", async () => {
    const res = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer valid-test-token");
    expect(res.status).toBe(200);
  });

  it("GET /protected rejects token from wrong issuer/realm", async () => {
    const token = buildUnsignedJwt({
      sub: "test-user",
      iss: currentTestIssuer().replace(/\/realms\/[^/]+$/, "/realms/wrong-realm"),
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const res = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it("GET /protected rejects malformed bearer token", async () => {
    const res = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer invalid.token.value");
    expect(res.status).toBe(401);
  });

  it("GET /protected rejects expired token", async () => {
    const token = buildUnsignedJwt({
      sub: "test-user",
      iss: currentTestIssuer(),
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const res = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

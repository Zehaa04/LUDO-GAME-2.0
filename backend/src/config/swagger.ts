export const swaggerSpec = {
  openapi: "3.0.0",
  info: {
    title: "Ludo Game API",
    version: "1.0.0",
    description:
      "REST API for the Ludo game backend. Provides game management, lobby, and realtime endpoints.",
  },
  servers: [{ url: "http://localhost:3000", description: "Development" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    schemas: {
      GameState: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["LOBBY", "ACTIVE", "FINISHED"] },
          players: { type: "array", items: { type: "string" } },
          pawnPositions: { type: "object" },
          currentTurn: { type: "string" },
          level: { type: "integer", enum: [0, 1, 2, 3, 4] },
        },
      },
      LobbyState: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          code: { type: "string" },
          hostId: { type: "string" },
          players: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                isHost: { type: "boolean" },
                joinedAt: { type: "string", format: "date-time" },
              },
            },
          },
          status: { type: "string", enum: ["WAITING", "STARTED", "CANCELLED"] },
          gameId: { type: "string", format: "uuid" },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: { type: "string" },
          details: { type: "array", items: { type: "object" } },
        },
      },
      LeaderboardEntry: {
        type: "object",
        properties: {
          rank: { type: "integer" },
          nickname: { type: "string" },
          xp: { type: "integer" },
          score: { type: "integer" },
        },
      },
    },
  },
  paths: {
    "/api/games": {
      get: {
        summary: "List games",
        tags: ["Games"],
        parameters: [
          { name: "level", in: "query", schema: { type: "integer", enum: [0, 1, 2, 3, 4] } },
          { name: "status", in: "query", schema: { type: "string", enum: ["LOBBY", "ACTIVE", "FINISHED"] } },
        ],
        responses: { "200": { description: "Array of GameState" } },
      },
      post: {
        summary: "Create game",
        tags: ["Games"],
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  playerNames: { type: "array", items: { type: "string" } },
                  level: { type: "integer", enum: [0, 1, 2, 3, 4] },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Created GameState" }, "400": { description: "Validation error" } },
      },
    },
    "/api/games/{id}": {
      get: {
        summary: "Get game by ID",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "GameState" }, "404": { description: "Not found" } },
      },
    },
    "/api/games/{id}/roll": {
      post: {
        summary: "Roll dice",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object", required: ["playerName"], properties: { playerName: { type: "string" } } },
            },
          },
        },
        responses: {
          "200": {
            description: "Dice value and updated game state",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { diceValue: { type: "integer" }, gameState: { $ref: "#/components/schemas/GameState" } },
                },
              },
            },
          },
        },
      },
    },
    "/api/games/{id}/move": {
      post: {
        summary: "Execute piece move",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["playerName", "pieceId", "diceValue"],
                properties: {
                  playerName: { type: "string" },
                  pieceId: { type: "integer", minimum: 0, maximum: 3 },
                  diceValue: { type: "integer", minimum: 1, maximum: 6 },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Move result",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { valid: { type: "boolean" }, reason: { type: "string" }, snapshot: { $ref: "#/components/schemas/GameState" } },
                },
              },
            },
          },
        },
      },
    },
    "/api/games/{id}/skip": {
      post: {
        summary: "Skip turn",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["playerName"], properties: { playerName: { type: "string" } } } } },
        },
        responses: { "200": { description: "Updated GameState" } },
      },
    },
    "/api/games/{id}/history": {
      get: {
        summary: "Move history",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Array of move events" } },
      },
    },
    "/api/games/{id}/text-state": {
      get: {
        summary: "Text representation (CLI)",
        tags: ["Games"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Plain text game state" } },
      },
    },
    "/api/lobby": {
      post: {
        summary: "Create lobby",
        tags: ["Lobby"],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["hostName"], properties: { hostName: { type: "string" } } } } },
        },
        responses: { "201": { description: "Created LobbyState" } },
      },
    },
    "/api/lobby/{code}": {
      get: {
        summary: "Get lobby by invite code",
        tags: ["Lobby"],
        parameters: [{ name: "code", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "LobbyState" }, "404": { description: "Not found" } },
      },
    },
    "/api/lobby/{code}/join": {
      post: {
        summary: "Join lobby",
        tags: ["Lobby"],
        parameters: [{ name: "code", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["playerName"], properties: { playerName: { type: "string" } } } } },
        },
        responses: { "200": { description: "Updated LobbyState" }, "404": { description: "Not found" }, "409": { description: "Full or duplicate" } },
      },
    },
    "/api/lobby/{id}/player/{playerId}": {
      delete: {
        summary: "Kick player (admin only)",
        tags: ["Lobby"],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" } },
          { name: "playerId", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["adminId"], properties: { adminId: { type: "string" } } } } },
        },
        responses: { "200": { description: "Updated LobbyState" }, "403": { description: "Forbidden" }, "404": { description: "Not found" } },
      },
    },
    "/api/lobby/{id}/leave": {
      post: {
        summary: "Leave lobby",
        tags: ["Lobby"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", properties: { playerId: { type: "string" }, playerName: { type: "string" } } } } },
        },
        responses: { "200": { description: "Updated LobbyState" }, "204": { description: "Lobby closed" }, "400": { description: "Validation error" }, "404": { description: "Not found" } },
      },
    },
    "/api/lobby/{id}/start": {
      post: {
        summary: "Start game (admin only)",
        tags: ["Lobby"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["adminId"], properties: { adminId: { type: "string" } } } } },
        },
        responses: { "201": { description: "Created GameState" }, "400": { description: "Not enough players" }, "403": { description: "Forbidden" } },
      },
    },
    "/api/lobby/{id}": {
      delete: {
        summary: "Cancel lobby (admin only)",
        tags: ["Lobby"],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: { "application/json": { schema: { type: "object", required: ["adminId"], properties: { adminId: { type: "string" } } } } },
        },
        responses: { "204": { description: "Deleted" }, "403": { description: "Forbidden" }, "404": { description: "Not found" } },
      },
    },
    "/api/leaderboard/global": {
      get: {
        summary: "Get global leaderboard",
        tags: ["Leaderboard"],
        parameters: [
          {
            name: "nickname",
            in: "query",
            required: false,
            schema: { type: "string" },
            description: "Optional nickname for including the requesting player's rank outside the top five.",
          },
        ],
        responses: {
          "200": {
            description: "Top five leaderboard plus optional requesting player rank",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    top5: {
                      type: "array",
                      items: { $ref: "#/components/schemas/LeaderboardEntry" },
                    },
                    requestingPlayer: {
                      oneOf: [
                        { $ref: "#/components/schemas/LeaderboardEntry" },
                        { type: "null" },
                      ],
                    },
                  },
                },
              },
            },
          },
          "500": { description: "Leaderboard query failed" },
        },
      },
    },
  },
};

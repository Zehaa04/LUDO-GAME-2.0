# Ludo Game ISEP01

## Project Overview
This project is part of an interdisciplinary software engineering project at Hof University.
The goal is to develop a multiplayer Ludo game platform that can be used via Web and CLI. A mobile client is not currently active in this repository.
The system will be implemented using Hexagonal Architecture and Microservices.

## Project Goals
- Multiplayer network game
- Persistent game state
- Replay functionality
- AI/Bot player
- Different game levels
- Notifications
- Web interface
- Mobile app (not currently active)
- CLI interface
- Automated tests
- Documentation
- Agile project management

## Architecture Overview
The system will follow Hexagonal Architecture (Ports & Adapters).

### Core
Contains:
- Game state
- Game rules
- Move validation
- Turn system
- Win condition
- Level system
- Replay logic

The Core must NOT depend on:
- Database
- Frontend
- Backend frameworks
- Microservices
- Keycloak
- Network code

### Ports
Ports define how the Core communicates with the outside world:
- Save game
- Load game
- Roll dice
- Send notification
- Get player input

### Adapters
Adapters implement the ports:
- Database adapter
- Notification service
- REST API
- WebSocket server
- Frontend
- CLI
- Keycloak authentication

## Project Structure
```
ludo-game-isep01/
│
├── backend/                          # Main backend service (Port 3000)
│   ├── prisma/                       # Database schemas & migrations
│   │   ├── main/                     # Main DB schema (users, lobbies)
│   │   └── game/                     # Game DB schema (game states)
│   ├── src/
│   │   ├── adapters/                 # External interface implementations
│   │   │   ├── in/                   # Primary adapters (controllers)
│   │   │   │   ├── rest/             # REST controllers
│   │   │   │   └── realtime/         # WebSocket server configuration
│   │   │   └── out/                  # Secondary adapters (repositories, publishers)
│   │   │       ├── dice/             # Dice service HTTP client
│   │   │       ├── publishers/       # Event publishers
│   │   │       ├── readiness/        # Readiness checks
│   │   │       ├── realtime/         # Real-time event publishers (Socket.IO)
│   │   │       └── repositories/     # Repository implementations
│   │   ├── application/              # Application business logic
│   │   │   └── services/             # Domain services (Game, Lobby, Auth, etc.)
│   │   ├── config/                   # Configuration (env, swagger)
│   │   ├── controllers/              # REST API controllers
│   │   ├── middleware/               # Express middleware (auth, error handler)
│   │   ├── ports/                    # Port interfaces (repositories, publishers)
│   │   └── types/                    # TypeScript type definitions
│   └── test/                         # Backend tests
│
├── core/                             # Domain core (no external dependencies)
│   ├── __tests__/                    # Core unit tests
│   ├── domain/                       # Domain events & payloads
│   ├── models/                       # Domain models
│   │   ├── Board.ts                  # Game board logic
│   │   ├── Figure.ts                 # Game pieces/pawns
│   │   ├── Game.ts                   # Game aggregate
│   │   ├── GameEngine.ts             # Game engine orchestrator
│   │   ├── Player.ts                 # Player entity
│   │   ├── RuleEngine.ts             # Rule validation
│   │   └── ...                       # Other domain models
│   ├── ports/                        # Core port interfaces
│   └── utils/                        # Utility functions
│
├── dice-service/                     # Isolated dice microservice (Port 3005)
│   ├── src/
│   │   ├── adapters/
│   │   │   └── in/
│   │   │       └── web/              # REST API (controller, router)
│   │   ├── application/              # Application service layer
│   │   ├── domain/                   # Domain logic (Dice entity)
│   │   └── index.ts                  # Service entry point
│   └── test/                         # Dice service tests
│
├── frontend/                         # React web client (Port 5173)
│   ├── public/
│   │   └── rules/                    # Game rules translations (JSON)
│   └── src/
│       ├── components/               # Reusable UI components
│       ├── game/                     # Game logic & rules (TypeScript)
│       ├── pages/                    # Page components
│       │   ├── LoginPage.tsx         # Login page
│       │   ├── LobbyPage.tsx         # Lobby management
│       │   ├── LevelsPage.tsx        # Level selection
│       │   └── RulesPage.tsx         # Rules display
│       └── styles/                   # Global styles
│
├── keycloak/                         # Keycloak authentication configuration
│
├── scripts/                          # Automation scripts
│   ├── smoke.sh                      # Smoke test automation
│   └── ...                           # Other helper scripts
│
├── tests/                            # End-to-end tests (Codeception)
│   └── acceptance/                   # E2E test suites
│
├── docker-compose.yml                # Main Docker Compose configuration
├── docker-compose.test.yml           # Test-specific Docker configuration
└── .gitlab-ci.yml                    # GitLab CI pipeline configuration
```

## Technology Stack
| Area | Technology |
|------|-----------|
| Backend | Node.js (TypeScript) |
| Core | TypeScript |
| Frontend | React |
| Mobile | Not currently active (the former React Native module was removed) |
| CLI | Python |
| Database | PostgreSQL |
| Authentication | Keycloak |
| Testing | Codeception |
| Project Management | Trello |
| Version Control | GitLab |


## Getting Started (Docker)
Prerequisites: Docker and Docker Compose.

### Start the stack
```
docker compose up --build
```
Run in the background (no watch logs in your terminal):
```
docker compose up --build -d
```

### Access services
- Frontend: http://localhost:5173
- Backend health: http://localhost:3000/health
- Keycloak: http://192.168.64.139:8080 (course server, realm `isep-01`)
- Postgres (main DB): `docker compose exec db-main psql -U ludo -d ludo_main`
- Postgres (game DB): `docker compose exec db-game psql -U ludo -d ludo_game`

### Stop the stack
```
docker compose down
```
Remove persisted database data:
```
docker compose down -v
```

Notes:
- Postgres data is stored in the `db_main_data` and `db_game_data` Docker volumes.
- If a port is already in use, edit the `ports` section in `docker-compose.yml`.
- The `dice-service` exists in the repository but is not part of the default Docker Compose stack yet.

## E2E Tests (Codeception)
The minimal E2E setup uses Codeception + Selenium in Docker.

Start the app stack in the background:
```
docker compose up --build -d
```

Run the E2E tests:
```
docker compose -f docker-compose.yml -f docker-compose.test.yml run --build --rm codeception
```
Current marker text used by E2E checks: `Welcome back`.

Stop everything:
```
docker compose -f docker-compose.yml -f docker-compose.test.yml down
```

## Backend Smoke Tests (Jest + Supertest)
These tests are intentionally small and focus on proving the backend is reachable and the HTTP contract stays stable (before the full game rules engine exists).

Run from the project root:
```
cd backend
npm install
npm test
```

What it checks right now:
- `/health` responds with `status: ok`
- `/api/games` supports list/create/get + 404
- `/protected` returns 401 without a token (auth boundary sanity; no Keycloak login automation yet)

## Frontend Unit Tests (Vitest + React Testing Library)
These tests cover the login page reachability flow:
- success path navigates to `/lobby`
- failure path shows error feedback and blocks navigation

Run:
```
npm run test:frontend
```

## Documentation / CI Consistency Check
Run the documentation consistency check (README vs compose/services/scripts/CI/E2E marker):
```
npm run test:docs
```

## Automated Smoke Tests (Docker + Auth)
Run a full stack wiring check (compose up, wait for services, Keycloak token, backend auth boundary):

```
npm run test:smoke
```

## Prisma Schema Validation
Validate both Prisma schemas (main + game):
```
npm run test:prisma:validate
```

## Seed Repeatability
Resets DB volumes, runs migrations + seed twice, and checks the expected counts:
```
npm run test:seed
```

## GitLab CI Pipeline
A GitLab pipeline is included in `.gitlab-ci.yml` with these stages:
- `validate`: Compose validation (`docker compose config`) + docs consistency (`npm run test:docs`) + Prisma schema validation for both schemas
- `build`: Docker image build checks for backend and frontend
- `smoke`: full Docker smoke + auth boundary (`scripts/smoke.sh`)
- `seed`: migration + seed repeatability check
- `backend`: Jest/Supertest backend contract tests
- `frontend`: Vitest/RTL frontend behavior checks
- `e2e`: Codeception browser tests (automatic + blocking)

The pipeline runs automatically on push and merge request updates.

### Run the same checks locally (same order)
```
docker compose config
npm run test:docs
npm run test:prisma:validate
docker build -t ludo-backend ./backend
docker build -t ludo-frontend ./frontend
npm run test:smoke
npm run test:seed
npm run test:backend
npm run test:frontend
```

### Manually trigger in GitLab
1. Push your branch.
2. Open the project in GitLab.
3. Go to **CI/CD > Pipelines**.
4. Click **Run pipeline** (optional; push/MR already triggers it).

## API Documentation (REST)
The Backend provides a REST API for game and lobby management. Base URL: `http://localhost:3000`

### Infrastructure Endpoints

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/health` | Service health check | None | `{"status":"not_ready","checks":[{"name":"db-main","status":"ok"},{"name":"db-game","status":"ok"},{"name":"keycloak","status":"ok","message":"Keycloak reachable"},{"name":"websocket","status":"ok","message":"Connected clients: 0"}]}` |
| **GET** | `/ready` | Readiness check (DB connections) | None | `{ "status": "ready", checks: [...] }` |
| **GET** | `/protected` | Test protected route (requires JWT) | None | `{ "message": "Protected route accessed", ... }` |
| **GET** | `/api-docs` | Swagger UI / JSON spec | None | Swagger documentation |

### Game Management Endpoints

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/api/games` | Get all games (filterable) | Query: `level` (0-4), `status` (LOBBY/ACTIVE/FINISHED) | `Array<GameState>` |
| **POST** | `/api/games` | Create a new game | `{ playerNames?: string[], level?: 0-4 }` | `GameState` (201 Created) |
| **GET** | `/api/games/:id` | Get specific game by ID | None | `GameState` or 404 |
| **POST** | `/api/games/:id/roll` | Roll dice for a player | `{ playerName: string }` | `{ diceValue: number, gameState: GameState }` |
| **POST** | `/api/games/:id/move` | Move a piece | `{ playerName: string, pieceId: 0-3, diceValue: 1-6 }` | Updated game state |
| **POST** | `/api/games/:id/skip` | Skip player's turn | `{ playerName: string }` | Updated game state |
| **GET** | `/api/games/:id/history` | Get move history | None | `Array<Move>` |
| **GET** | `/api/games/:id/text-state` | Get game state as plain text | None | Plain text representation |

### Lobby Management Endpoints

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **POST** | `/api/lobby` | Create a new lobby | `{ hostName: string, level?: 0-4 }` | `Lobby` (201 Created) |
| **GET** | `/api/lobby/:code` | Get lobby by code | None | `Lobby` or 404 |
| **POST** | `/api/lobby/:code/join` | Join a lobby | `{ playerName: string }` | Updated `Lobby` |
| **DELETE** | `/api/lobby/:id/player/:playerId` | Kick a player from lobby | `{ adminId: string }` | Updated `Lobby` |
| **POST** | `/api/lobby/:id/start` | Start the game from lobby | `{ adminId: string }` | `GameState` (201 Created) |
| **DELETE** | `/api/lobby/:id` | Delete a lobby | `{ adminId: string }` | 204 No Content |

### Dice Microservice API (Port 3005)
The isolated Dice utility is exposed independently as an internal microservice. Base URL: `http://localhost:3005`

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/health` | Service health check | None | `{ "status": "ok", "service": "dice-microservice" }` |
| **GET** | `/api/v1/dice/roll` | Roll a random 1-6 dice | None | `{ "value": number }` |

### Leaderboard API (Port 3000)
THe Leaderboard data is fetched from ludo-main DB via Backend. Base URL: `http://localhost:3000`

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/api/leaderboard/global` | This URL is intended for players logged in as Guest, It returns only Top 5 Players | None | `{
  "top5": [
    { "rank": 1, "nickname": "carol", "xp": 200, "score": 490 },
    { "rank": 2, "nickname": "alice", "xp": 120, "score": 340 },
    { "rank": 3, "nickname": "denny", "xp": 100, "score": 200 },
    { "rank": 4, "nickname": "emma",  "xp": 90,  "score": 500 },
    { "rank": 5, "nickname": "bob",   "xp": 80,  "score": 210 }
  ],
  "requestingPlayer": null      
}` |

| **GET** | `/api/leaderboard/global?nickname=<nickname>` | This Url is intended for a authenticated Player, because this query returns Top 5 Player, and if <nickname> is not in Top 5 it returns their Information seperately | None | `{ "top5": [
    { "rank": 1, "nickname": "carol", "xp": 200, "score": 490 },
    { "rank": 2, "nickname": "alice", "xp": 120, "score": 340 },
    { "rank": 3, "nickname": "denny", "xp": 100, "score": 200 },
    { "rank": 4, "nickname": "emma",  "xp": 90,  "score": 500 },
    { "rank": 5, "nickname": "bob",   "xp": 80,  "score": 210 }
  ],
  { "rank": 7, "nickname": "grace", "xp": 10, "score": 50 }` #Example for player nickname=grace 
}|

---

## Real-time API (WebSocket)

The backend provides real-time updates via **Socket.IO** for game state synchronization and lobby events.

### Connection

**URL:** `ws://localhost:3000` (same as HTTP server)  
**Client Library:** `socket.io-client`

```bash
npm install socket.io-client
```
---

### Game Events

| Event | Direction | Payload | Description |
|-------|-----------|---------|-------------|
| `game:join` | Client → Server | `{ gameId, playerName }` | Join a game room |
| `game:joined` | Server → Client | `{ ok, gameId, game? }` | Successfully joined game |
| `game:leave` | Client → Server | `{ gameId }` | Leave a game room |
| `game:left` | Server → Client | `{ gameId, socketId }` | Player left notification |
| `game:state:get` | Client → Server | `{ gameId }` | Request current game state |
| `game:state` | Server → Client | `{ ok, gameId, game }` | Game state response |
| `game:updated` | Server → Client | `GameState` | Real-time game state update |
| `game:event` | Server → Client | `{ type, gameId, playerName, sentAt }` | Game event notification |
| `game:error` | Server → Client | `{ code, message, gameId }` | Game error occurred |

**Event Types:** `PLAYER_JOINED`, `PLAYER_LEFT`, `PLAYER_DISCONNECTED`

---

### Lobby Events

| Event | Direction | Payload | Description |
|-------|-----------|---------|-------------|
| `lobby:join` | Client → Server | `{ lobbyId, playerName }` | Join a lobby room |
| `lobby:joined` | Server → Client | `{ ok, lobbyId }` | Successfully joined lobby |
| `lobby:leave` | Client → Server | `{ lobbyId }` | Leave a lobby room |
| `lobby:left` | Server → Client | `{ ok, lobbyId }` | Left lobby notification |
| `lobby:event` | Server → Client | `{ type, lobbyId, playerName, sentAt }` | Lobby event notification |
| `lobby:error` | Server → Client | `{ code, message, lobbyId }` | Lobby error occurred |

---

### Error Codes

| Code | Description | Solution |
|------|-------------|----------|
| `INVALID_GAME_ID` | Game ID is missing or empty | Validate gameId before emitting |
| `GAME_NOT_FOUND` | Game does not exist | Check if game exists via REST API |
| `GAME_STATE_UNAVAILABLE` | Cannot retrieve game state | Retry or show error message |
| `INVALID_LOBBY_ID` | Lobby ID is missing or empty | Validate lobbyId before emitting |

---

### Data Models (Shared)

#### GameState
Defined in `/core/game.types.ts`:
- `id`: string (Unique identifier)
- `status`: 'LOBBY' | 'ACTIVE' | 'FINISHED'
- `players`: string[] (List of player IDs)
- `pawnPositions`: Record<string, number> (Map of pawns to board tiles)
- `currentTurn`: 'RED' | 'BLUE' | 'GREEN' | 'YELLOW'
- `level`: 0 | 1 | 2 | 3 | 4 (Game difficulty level)
- `moveHistory`: Array<Move> (History of all moves made)

#### Lobby
- `id`: string (Unique identifier)
- `code`: string (5-character alphanumeric code, e.g., "A7K9B")
- `hostId`: string (ID of the lobby host/admin)
- `players`: Array<{ id: string, name: string }> (List of players in lobby)
- `level`: 0 | 1 | 2 | 3 | 4 (Game difficulty level)
- `isStarting`: boolean (Whether the game is starting)

#### Move
- `playerName`: string
- `pieceId`: number (0-3)
- `diceValue`: number (1-6)
- `fromTile`: number
- `toTile`: number
- `timestamp`: Date

## DB and DB-Schema Setup
After pulling, run the following from 'backend/' folder:


1. `cp .env.example .env`
2. `npm install`
3. `npx prisma generate --schema=prisma/main/schema.prisma`
4. `npx prisma generate --schema=prisma/game/schema.prisma`
5. `cd ..`
6. `docker compose up db-main db-game -d` (from project root)
7. `cd backend`
8. `npx prisma migrate deploy --schema=prisma/main/schema.prisma`
9. `npx prisma migrate deploy --schema=prisma/game/schema.prisma`
10. `npx prisma db seed` (demo data)

To check if the Demo data has been generated


11. `docker compose exec db-main psql -U ludo -d ludo_main -c "SELECT nickname FROM player;"` 
        Output should be names: alice, bob, carol, denny

12. `docker compose exec db-game psql -U ludo -d ludo_game -c "SELECT game_id, serial_no FROM game_state;"` 
        Output should be some four long game IDs and serial numbers

## Rules translations

Rules translations are stored in `frontend/public/rules/`.

To add a new language, copy `frontend/public/rules/template.json`, rename it to the language code, for example `fr.json`, and translate all rule text strings.

The rules page loads the selected language from `/rules/{lang}.json` and saves the selected language in localStorage.

## Docker Production

For Launching the full setup using prod.yaml:

1. In the root directory, run: `docker compose -f docker-compose.prod.yml up -d --build`

2. TO check if everything is working, `curl http://localhost:3000/ready | jq`  
-> Output should "ok" for all four services. For Keycloak to return "ok", the device needs to be in the HAWHOF's Network (physically or through VPN)
-


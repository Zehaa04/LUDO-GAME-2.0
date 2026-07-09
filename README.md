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
├── cli/                              # Python CLI client
│   ├── src/
│   │   ├── api_client.py             # REST API client
│   │   ├── websocket_client.py       # WebSocket client for real-time updates
│   │   └── config.py                 # CLI configuration
│   ├── main.py                       # CLI entry point
│   └── requirements.txt              # Python dependencies
│
├── core/                             # Domain core (no external dependencies)
│   ├── __tests__/                    # Core unit tests
│   ├── bot/                          # AI/Bot player implementation
│   │   ├── SimpleBot.ts              # Basic AI player logic
│   │   └── MoveExecutor.ts           # Bot move execution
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
│       ├── auth/                     # Keycloak authentication
│       ├── components/               # Reusable UI components
│       ├── game/                     # Game logic & rules (TypeScript)
│       ├── pages/                    # Page components
│       │   ├── LoginPage.tsx         # Login page
│       │   ├── LobbyPage.tsx         # Lobby management
│       │   ├── LevelsPage.tsx        # Level selection
│       │   └── RulesPage.tsx         # Rules display
│       ├── styles/                   # Global styles
│       └── utils/                    # Helper utilities
│
├── grafana/                          # Monitoring & observability
│   ├── dashboards/                   # Grafana dashboard configurations
│   └── datasources/                  # Prometheus datasource config
│
├── keycloak/                         # Keycloak authentication configuration
│   └── import/                       # Realm import configuration
│
├── scripts/                          # Automation scripts
│   ├── test_all.sh                   # Complete test suite runner
│   ├── smoke.sh                      # Smoke test automation
│   ├── seed_repeatability.sh         # Database seed testing
│   ├── prisma_validate.sh            # Prisma schema validation
│   ├── doc_consistency.sh            # Documentation consistency check
│   └── db_integration.sh             # Database integration tests
│
├── tests/                            # End-to-end tests (Codeception)
│   ├── acceptance/                   # E2E test suites
│   ├── composer.json                 # Codeception dependencies
│   └── codeception.yml               # Codeception configuration
│
├── .opencode/                        # Opencode AI assistant configuration
├── docs/                             # Documentation templates
├── entrypoint.sh                     # Backend container startup script
├── alerts.yaml                       # Prometheus alerting rules
├── promotheus.yaml                   # Prometheus scraping configuration
├── docker-compose.yml                # Main Docker Compose configuration
├── docker-compose.prod.yml           # Production deployment configuration
├── docker-compose.test.yml           # E2E test Docker configuration
├── docker-compose.smoke.yml          # Smoke test Docker configuration
├── docker-compose.db-test.yml        # Database test Docker configuration
├── .env.example                      # Environment variables template
├── .env.vm.example                   # VM deployment environment template
└── package.json                       # Root npm scripts & dependencies
```

## Technology Stack
| Area | Technology |
|------|-----------|
| Backend | Node.js (TypeScript) |
| Core | TypeScript |
| Frontend | React (Vite) |
| Mobile | Not currently active (the former React Native module was removed) |
| CLI | Python 3 |
| Database | PostgreSQL 15 |
| ORM | Prisma |
| Authentication | Keycloak |
| Real-time | Socket.IO |
| API Documentation | Swagger/OpenAPI |
| Testing (Backend/Frontend/Core) | Jest, Vitest |
| Testing (E2E) | Codeception + Selenium |
| Monitoring | Prometheus + Grafana |
| Containerization | Docker & Docker Compose |
| Project Management | Trello |
| Version Control | Git |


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
- Backend readiness: http://localhost:3000/ready
- Backend API docs: http://localhost:3000/api-docs
- Dice service: http://localhost:3005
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
- The default development Compose file starts frontend, backend, and both databases. The production Compose file also starts the Dice service with health checks.
- Dice service is built as a separate container in both dev and prod configurations.

## VM Deployment
The university VM currently used for shared manual testing is:

| Field | Value |
|-------|-------|
| Hostname | `jh-idsp-01` |
| VM IP | `192.168.64.131` |
| OS | Ubuntu 24.04.4 LTS |
| Docker | 29.5.2 |
| Docker Compose | v5.1.4 |
| External Keycloak | `http://192.168.64.139:8080`, realm `isep-01` |

The VM deployment uses `docker-compose.prod.yml`. It keeps PostgreSQL inside the Docker network and exposes only the browser-facing services by default:

- Frontend: `http://192.168.64.131:5173`
- Backend/API/Socket.IO: `http://192.168.64.131:3000`
- Dice service: internal Docker URL `http://dice-service:3005`
- Databases: internal Docker URLs `db-main:5432` and `db-game:5432`

Prepare the VM:
```
git clone <repo-url>
cd ludo-game-isep01
git checkout <deployment-branch>
cp .env.vm.example .env
```

Review `.env` before starting. `KEYCLOAK_ADMIN_CLIENT_SECRET` must stay empty unless the external Keycloak admin client is configured and the secret is available.

Validate and start the VM stack:
```
docker compose -f docker-compose.prod.yml --env-file .env config
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml --env-file .env ps
```

Check logs and readiness:
```
docker compose -f docker-compose.prod.yml --env-file .env logs --tail=100 backend frontend dice-service
curl http://192.168.64.131:3000/health
curl http://192.168.64.131:3000/ready
```

Optional seed for demo data:
```
docker compose -f docker-compose.prod.yml --env-file .env exec backend npx prisma db seed --schema prisma/main/schema.prisma
```

Stop the VM stack without deleting data:
```
docker compose -f docker-compose.prod.yml --env-file .env down
```

Do not use `down -v` on the VM unless the database data should be deleted.

VM firewall recommendation:
- allow `5173/tcp` for the frontend
- allow `3000/tcp` for backend/API/Socket.IO
- keep PostgreSQL ports closed externally
- keep `3005/tcp` closed externally unless Dice service debugging is required

Keycloak must allow the VM frontend URL in the `frontend` client:
- redirect URI: `http://192.168.64.131:5173/auth/callback`
- web origin: `http://192.168.64.131:5173`

Backend container uses `entrypoint.sh` to automatically run Prisma migrations on startup.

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

## CLI Client (Python)
The CLI client provides a command-line interface for playing Ludo.

Install dependencies:
```
cd cli
pip install -r requirements.txt
```

Run the CLI:
```
python main.py
```

The CLI supports:
- REST API communication with backend
- Real-time updates via WebSocket
- Game state visualization in terminal
- Bot player integration

## Frontend Unit Tests (Vitest + React Testing Library)
These tests cover the login page reachability flow:
- success path navigates to `/lobby`
- failure path shows error feedback and blocks navigation

Run:
```
npm run test:frontend
```

## Documentation Consistency Check
Run the documentation consistency check (README vs compose/services/scripts/E2E marker):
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

## Local Test Workflow
The documented local workflow is the authoritative validation path for this project phase.

Run the complete automated test chain locally:
```
npm run test:all
```

### Run individual checks locally
```
docker compose config
npm run test:docs
npm run test:prisma:validate
npm run test:compose:prod
npm run test:builds
npm run test:smoke
npm run test:seed
npm run test:db:integration
npm run test:backend
npm run test:frontend
npm run test:core
npm run test:dice
npm run test:e2e
```

## API Documentation (REST)
The Backend provides a REST API for game and lobby management. Base URL: `http://localhost:3000`

### Infrastructure Endpoints

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/health` | Service health check | None | `{ "status": "ok" }` |
| **GET** | `/ready` | Readiness check (DB connections, Keycloak, WebSocket) | None | `{"status":"ready","checks":[{"name":"db-main","status":"ok"},{"name":"db-game","status":"ok"},{"name":"keycloak","status":"ok","message":"Keycloak reachable"},{"name":"websocket","status":"ok","message":"Connected clients: 0"}]}` |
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
The Leaderboard data is fetched from ludo-main DB via Backend. Base URL: `http://localhost:3000`

| Method | Endpoint | Description | Request Body | Response |
|--------|----------|-------------|--------------|----------|
| **GET** | `/api/leaderboard/global` | This URL is intended for players logged in as Guest, It returns only Top 5 Players | None | `{ "top5": [ { "rank": 1, "nickname": "carol", "xp": 200, "score": 490 }, { "rank": 2, "nickname": "alice", "xp": 120, "score": 340 }, { "rank": 3, "nickname": "denny", "xp": 100, "score": 200 }, { "rank": 4, "nickname": "emma",  "xp": 90,  "score": 500 }, { "rank": 5, "nickname": "bob",   "xp": 80,  "score": 210 } ], "requestingPlayer": null }` |
| **GET** | `/api/leaderboard/global?nickname=<nickname>` | This URL is intended for an authenticated player. It returns the Top 5 and, if `<nickname>` is outside the Top 5, also returns that player's rank separately. | None | `{ "top5": [ { "rank": 1, "nickname": "carol", "xp": 200, "score": 490 }, { "rank": 2, "nickname": "alice", "xp": 120, "score": 340 }, { "rank": 3, "nickname": "denny", "xp": 100, "score": 200 }, { "rank": 4, "nickname": "emma", "xp": 90, "score": 500 }, { "rank": 5, "nickname": "bob", "xp": 80, "score": 210 } ], "requestingPlayer": { "rank": 7, "nickname": "grace", "xp": 10, "score": 50 } }` |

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

## Environment Configuration
Copy the environment template and configure as needed:
```
cp .env.example .env
```

Key environment variables:
- `KEYCLOAK_URL`: Keycloak server URL
- `KEYCLOAK_REALM`: Keycloak realm name
- `CORS_ORIGIN`: Allowed CORS origins
- `VITE_API_URL`: Backend API URL for frontend
- `VITE_SOCKET_URL`: WebSocket server URL for frontend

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

Note: When running in Docker containers, migrations are automatically applied via `entrypoint.sh`.

To check if the Demo data has been generated


11. `docker compose exec db-main psql -U ludo -d ludo_main -c "SELECT nickname FROM player;"` 
        Output should be names: alice, bob, carol, denny

12. `docker compose exec db-game psql -U ludo -d ludo_game -c "SELECT game_id, serial_no FROM game_state;"` 
        Output should be some four long game IDs and serial numbers

## Rules translations

Rules translations are stored in `frontend/public/rules/`.

To add a new language, copy `frontend/public/rules/template.json`, rename it to the language code, for example `fr.json`, and translate all rule text strings.

The rules page loads the selected language from `/rules/{lang}.json` and saves the selected language in localStorage.

## Docker Configuration

All services are containerized with dedicated Dockerfiles:
- `backend/Dockerfile` - Node.js backend with Prisma
- `frontend/Dockerfile` - React/Vite frontend
- `dice-service/Dockerfile` - Isolated dice microservice

The backend uses `entrypoint.sh` to automatically run database migrations on container startup before starting the server.

## Docker Production

For Launching the full setup using prod.yaml:

1. In the root directory, run: `docker compose -f docker-compose.prod.yml up -d --build`

2. To check if everything is working, `curl http://localhost:3000/ready | jq`  
-> Response should be "ok" for all four services. For Keycloak to return "ok", the device needs to be in the HAWHof's Network (physically or through VPN)

3. You can shut it down with: `docker compose -f docker-compose.prod.yml down`

Note: Dice service is containerized and started automatically in production configuration.

---

## Grafana Monitoring Setup

The backend exposes metrics via Prometheus. Grafana visualizes them.

**Note:** Grafana and Prometheus are NOT included in the main `docker-compose.yml`. They must be started manually.

### Configuration Files
- `promotheus.yaml`: Prometheus scraping configuration (note: filename typo preserved for compatibility)
- `alerts.yaml`: Prometheus alerting rules
- `grafana/dashboards/ludo-dashboard.json`: Pre-configured Grafana dashboard
- `grafana/datasources/datasource.yaml`: Prometheus datasource configuration

### Start Grafana & Prometheus

**Manual start**

```bash
docker run -d --name ludo-grafana -p 3001:3000 grafana/grafana:latest
docker run -d --name ludo-prometheus -p 9090:9090 -v ./promotheus.yaml:/etc/prometheus/prometheus.yml prom/prometheus:latest
```

---

### Build Core First! (Important)

```bash
# 1. Build Core (MUST be done before backend)
cd core
npm install
npm run build

# 2. Build Backend
cd ../backend
npm install
npm run prisma:generate
npm run build

# 3. Start Backend
npm run dev
```

---

### Verify Everything Works

```bash
# Health check
curl http://localhost:3000/health
# Expected: {"status":"ok","service":"ludo-backend"}

# Metrics endpoint
curl http://localhost:3000/metrics

# Check containers
docker ps | grep grafana
```

---

### Import Grafana Dashboard

1. Open Grafana: `http://localhost:3001`
2. Login: `admin` / `admin` (change password on first login)
3. **Dashboards → Browse → New → Import**
4. Upload `grafana/dashboards/ludo-dashboard.json`
5. Select **Prometheus** as data source
6. Click **Import**

**Dashboard URL:**
```
http://localhost:3001/d/adfdp5w/ludo-monitoring-new?orgId=1&from=now-1h&to=now&timezone=browser
```

---

### Available Metrics

| Metric | Description |
|--------|-------------|
| `http_requests_total` | Total HTTP requests |
| `http_request_duration_ms` | Request duration in ms |
| `ludo_active_players` | Currently active players |
| `ludo_active_games` | Active games in memory |
| `ludo_active_lobbies` | Active lobbies |
| `ludo_websocket_connections` | WebSocket connections |
| `nodejs_heap_size_used_bytes` | Node.js heap usage |

---

### Troubleshooting

#### Port 3000 already in use

```bash
docker-compose down
# Or use different port:
PORT=3002 npm run dev
```

#### `Cannot find module '@prisma/client-main'`

```bash
npm run prisma:generate
```

#### `Cannot find module '@core/...'`

```bash
cd ../core && npm run build && cd ../backend
```

#### `promotheus.yaml` not found

The file `promotheus.yaml` already exists in the root folder. It configures Prometheus to scrape:
- Backend metrics on port 3000
- Dice service metrics on port 3005
- Node exporter metrics on port 9100

If you need to modify it:

```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'ludo-backend'
    static_configs:
      - targets: ['host.docker.internal:3000']
    metrics_path: '/metrics'
    scrape_interval: 10s
```

#### Grafana login not working

```bash
docker rm -f ludo-grafana
docker run -d --name ludo-grafana -p 3001:3000 -e GF_SECURITY_ADMIN_USER=admin -e GF_SECURITY_ADMIN_PASSWORD=ludo123 grafana/grafana:latest
```

---

### Important Notes

- **Core must be built BEFORE backend**
- `promotheus.yaml` must be in the **root folder**
- Grafana default login: `admin` / `admin`
- Change password on first login

---

### Ports Overview

| Service | Port | URL |
|---------|------|-----|
| Backend | 3000 | `http://localhost:3000` |
| Grafana | 3001 | `http://localhost:3001` |
| Prometheus | 9090 | `http://localhost:9090` |
| Frontend | 5173 | `http://localhost:5173` |

---

### Everything works when:

| Test | Expected |
|------|----------|
| `curl http://localhost:3000/health` | `{"status":"ok"}` |
| `curl http://localhost:3000/metrics` | Many metric lines |
| `docker ps | grep grafana` | Container running |
| `http://localhost:3001` | Grafana login page |

---

### Reset everything

```bash
docker-compose down
docker-compose up -d
cd backend && npm run dev
```

---


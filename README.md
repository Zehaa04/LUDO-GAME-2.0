# Ludo Game ISEP01

## Project Overview
This repository contains the final submission for the interdisciplinary software engineering project at Hof University of Applied Sciences.

The project implements a multiplayer Ludo platform with:
- a React web client
- a Python CLI client
- a TypeScript backend
- a shared TypeScript game core
- an isolated dice microservice
- PostgreSQL persistence
- Keycloak-based authentication
- real-time updates via Socket.IO

The architecture follows a hexagonal (Ports and Adapters) style so that the game logic remains reusable and independent from transport, UI, and storage concerns.

## Team Members
- Marina Vereshchagina
- Smit Kotadiya
- Rama Alradi
- Isaac Eid Baskhyron Zaky
- Emrah Zehic
- Pratham Singh Pelwar
- Antonio Melero Parra

## Final Submission Scope
The repository currently contains:
- Web gameplay via React
- CLI gameplay via Python
- Multiplayer lobby and game flow
- Guest and authenticated play
- AI bot support
- Multiple game levels and optional rules
- PostgreSQL persistence for application and game data
- Swagger/OpenAPI documentation
- Automated tests for backend, frontend, core, dice service, smoke checks, DB integration, and E2E
- Docker-based local and VM deployment

Not part of the active repository scope:
- a native mobile client

## Known Limitations
- The repository does not include an active native mobile client.
- Authentication depends on the external Keycloak server configured for the project environment.
- Grafana and Prometheus configuration is included, but monitoring is not started by the default compose stack.
- VM deployment assumes the configured university network environment and matching Keycloak redirect settings.
- If the dice microservice or external auth infrastructure is unavailable, affected flows may be degraded even when the main app containers are running.
- The README summarizes the main APIs and workflows; Swagger and the current code remain the detailed source of truth.

## Repository Structure
```text
ludo-game-isep01/
|-- backend/                 TypeScript backend API, auth, realtime, persistence
|-- cli/                     Python command-line client
|-- core/                    Shared game logic and rules
|-- dice-service/            Isolated dice microservice
|-- frontend/                React/Vite web client
|-- grafana/                 Grafana dashboards and datasource config
|-- infrastructure/          Deployment helpers such as nginx config
|-- keycloak/                Realm-related configuration
|-- scripts/                 Validation and automation scripts
|-- tests/                   Codeception-based E2E tests
|-- docker-compose*.yml      Compose files for dev, prod, smoke, DB, E2E, and monitoring
|-- .env.example             Local environment template
|-- .env.vm.example          VM deployment template
|-- entrypoint.sh            Backend container startup script
|-- package.json             Root build and test scripts
`-- README.md
```

## Technology Stack
| Area | Technology |
|------|------------|
| Frontend | React, Vite, TypeScript |
| Backend | Node.js, Express, TypeScript |
| Shared Core | TypeScript |
| CLI | Python 3 |
| Realtime | Socket.IO |
| Database | PostgreSQL 15 |
| ORM | Prisma |
| Authentication | Keycloak |
| Dice Service | Express, TypeScript |
| API Docs | Swagger UI / OpenAPI |
| Tests | Jest, Vitest, Supertest, Codeception, Selenium |
| Monitoring | Prometheus, Grafana |
| Deployment | Docker, Docker Compose |

## Architecture Summary
The system is split into:

- `core/`: the reusable game domain with rules, turns, validation, bot logic, and scoring
- `backend/`: the HTTP, authentication, persistence, and realtime adapter layer
- `frontend/`: the browser client
- `cli/`: the text-based client
- `dice-service/`: the isolated randomness service

The core is intentionally kept independent from:
- UI frameworks
- database implementations
- Keycloak
- HTTP and WebSocket transport details

## Environment Templates
Use the provided templates as the starting point:

- local development: `.env.example`
- university VM deployment: `.env.vm.example`

Important variables include:
- `CORS_ORIGIN`
- `FRONTEND_URL`
- `VITE_API_URL`
- `VITE_SOCKET_URL`
- `VITE_ALLOWED_HOSTS`
- `KEYCLOAK_URL`
- `KEYCLOAK_REALM`
- `KEYCLOAK_ISSUER`
- `KEYCLOAK_JWKS_URI`
- `DICE_SERVICE_URL`

Do not commit real secrets. Keep `KEYCLOAK_ADMIN_CLIENT_SECRET` private if it is used.

## Local Setup
### Prerequisites
- Docker
- Docker Compose
- Node.js and npm if you want to run individual packages outside Docker
- Python 3 if you want to run the CLI locally

### Start the local stack
```bash
cp .env.example .env
docker compose up --build -d
```

### Local services
- Frontend: [http://localhost:5173](http://localhost:5173)
- Backend health: [http://localhost:3000/health](http://localhost:3000/health)
- Backend readiness: [http://localhost:3000/ready](http://localhost:3000/ready)
- Swagger UI: [http://localhost:3000/api-docs](http://localhost:3000/api-docs)
- Dice service: [http://localhost:3005/api/v1/dice/roll](http://localhost:3005/api/v1/dice/roll)
- External Keycloak used by the project: `http://192.168.64.139:8080`

### Stop the local stack
```bash
docker compose down
```

Remove local database volumes:
```bash
docker compose down -v
```

### Notes about local Docker
- `docker-compose.yml` starts frontend, backend, `db-main`, `db-game`, and `dice-service`.
- The backend uses Docker-internal database service names.
- The frontend uses `VITE_API_URL` and `VITE_SOCKET_URL`.
- The backend runs Prisma migrations during container startup via `entrypoint.sh`.

## VM Deployment
The final shared VM setup uses `docker-compose.prod.yml`.

Known VM values used by the team:

| Field | Value |
|------|-------|
| Hostname | `jh-idsp-01` |
| VM IP | `192.168.64.131` |
| External Keycloak | `http://192.168.64.139:8080` |
| Realm | `isep-01` |

### VM deployment steps
```bash
git clone <repo-url>
cd ludo-game-isep01
cp .env.vm.example .env
docker compose -f docker-compose.prod.yml --env-file .env config
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml --env-file .env ps
```

### VM public entrypoints
- Frontend: `http://192.168.64.131:5173`
- Backend API and Socket.IO: `http://192.168.64.131:3000`

### Important VM notes
- In production compose, public backend traffic goes through the `backend-load-balancer` service.
- PostgreSQL stays inside the Docker network.
- `dice-service` is consumed internally through `http://dice-service:3005`.
- The frontend must use VM-facing values for `VITE_API_URL`, `VITE_SOCKET_URL`, and `VITE_ALLOWED_HOSTS`.
- Keycloak must allow `http://192.168.64.131:5173/auth/callback` as a redirect URI and `http://192.168.64.131:5173` as a web origin for the `frontend` client.

### VM health checks
```bash
docker compose -f docker-compose.prod.yml --env-file .env logs --tail=100 backend frontend dice-service backend-load-balancer
curl http://192.168.64.131:3000/health
curl http://192.168.64.131:3000/ready
```

### VM seed data
Optional demo seed:
```bash
docker compose -f docker-compose.prod.yml --env-file .env exec backend npx prisma db seed --schema prisma/main/schema.prisma
```

### Stop VM deployment
```bash
docker compose -f docker-compose.prod.yml --env-file .env down
```

Do not use `down -v` on the VM unless you explicitly want to delete database data.

## Database Setup Outside Docker
If you want to prepare Prisma manually:

```bash
cd backend
npm install
npx prisma generate --schema prisma/main/schema.prisma
npx prisma generate --schema prisma/game/schema.prisma
npx prisma migrate deploy --schema prisma/main/schema.prisma
npx prisma migrate deploy --schema prisma/game/schema.prisma
npx prisma db seed
```

Useful checks:
```bash
docker compose exec db-main psql -U ludo -d ludo_main -c "SELECT nickname FROM player;"
docker compose exec db-game psql -U ludo -d ludo_game -c "SELECT game_id, serial_no FROM game_state;"
```

## Running the Clients
### Web client
The React client is included in the Docker stack and is normally accessed through:
- local: `http://localhost:5173`
- VM: `http://192.168.64.131:5173`

### CLI client
Install dependencies:
```bash
cd cli
pip install -r requirements.txt
```

Run:
```bash
python main.py
```

CLI capabilities include:
- guest play
- REST-based game actions
- realtime Socket.IO updates
- session persistence
- bot-compatible multiplayer flow

## Testing
The root `package.json` defines the main validation commands for the final submission.

### Full local validation
```bash
npm run test:all
```

### Individual checks
```bash
docker compose config
npm run test:prisma:validate
npm run test:compose:prod
npm run test:builds
npm run test:backend
npm run test:frontend
npm run test:core
npm run test:dice
npm run test:db:integration
npm run test:smoke
npm run test:seed
npm run test:e2e
```

### What the main test groups cover
- `test:backend`: backend Jest suite
- `test:frontend`: frontend Vitest suite
- `test:core`: shared rules and core logic tests
- `test:dice`: dice service tests
- `test:db:integration`: DB-oriented integration checks
- `test:smoke`: Docker wiring, auth boundary, and readiness checks
- `test:seed`: repeatability of schema + seed behavior
- `test:e2e`: Codeception browser-based E2E flow

### E2E tests
The E2E suite uses Codeception with Selenium.

Start the app stack:
```bash
docker compose up --build -d
```

Run:
```bash
docker compose -f docker-compose.yml -f docker-compose.test.yml run --build --rm codeception
```

The current UI marker used by the E2E checks is `Welcome back`.

## API Overview
Swagger UI is available at:
- local: [http://localhost:3000/api-docs](http://localhost:3000/api-docs)

### Infrastructure endpoints
- `GET /health`
- `GET /ready`
- `GET /protected`
- `GET /api-docs`

### Game endpoints
- `GET /api/games`
- `POST /api/games`
- `GET /api/games/:id`
- `POST /api/games/:id/roll`
- `POST /api/games/:id/move`
- `POST /api/games/:id/skip`
- `GET /api/games/:id/history`
- `GET /api/games/:id/text-state`

### Lobby endpoints
- `POST /api/lobby`
- `GET /api/lobby/:code`
- `POST /api/lobby/:code/join`
- `DELETE /api/lobby/:id/player/:playerId`
- `POST /api/lobby/:id/leave`
- `POST /api/lobby/:id/start`
- `POST /api/lobby/:id/add-bot`
- `DELETE /api/lobby/:id`

### Leaderboard endpoint
- `GET /api/leaderboard/global`
- `GET /api/leaderboard/global?nickname=<nickname>`

### Dice service endpoints
- `GET /health`
- `GET /api/v1/dice/roll`

## Realtime API Overview
The backend exposes Socket.IO events for lobby and game synchronization.

Main event groups:
- `game:*`
- `lobby:*`

Examples used by the application:
- `game:join`
- `game:state`
- `game:updated`
- `game:event`
- `game:error`
- `lobby:join`
- `lobby:joined`
- `lobby:left`
- `lobby:event`
- `lobby:error`

The frontend uses `VITE_SOCKET_URL` for the realtime connection target.

## Monitoring
Grafana and Prometheus are included as configuration assets in the repository but are not started by the default compose stack.

Relevant files:
- `promotheus.yaml`
- `alerts.yaml`
- `grafana/dashboards/ludo-dashboard.json`
- `grafana/datasources/datasource.yaml`
- `docker-compose.monitoring.yml`

The backend exposes Prometheus-compatible metrics at `/metrics`. Monitoring can be started manually for local experiments or through the optional production monitoring overlay on the VM.

Manual local startup example:
```bash
docker run -d --name ludo-grafana -p 3001:3000 grafana/grafana:latest
docker run -d --name ludo-prometheus -p 9090:9090 -v ./promotheus.yaml:/etc/prometheus/prometheus.yml prom/prometheus:latest
```

Default local monitoring URLs:
- Grafana: [http://localhost:3001](http://localhost:3001)
- Prometheus: [http://localhost:9090](http://localhost:9090)

Optional VM overlay:
```bash
docker compose -f docker-compose.prod.yml -f docker-compose.monitoring.yml --env-file .env up -d --build
```

Overlay notes:
- Grafana can be exposed on VM port `3001`.
- Prometheus is intended to stay internal or VM-local depending on the overlay configuration.
- The monitoring overlay is optional and does not change core gameplay behavior.

## Rules Translations
Rules translations are stored in:
- `frontend/public/rules/`

To add a new translation:
1. copy `frontend/public/rules/template.json`
2. rename it to the language code, for example `fr.json`
3. translate all rule strings

## Submission Notes
For the final submission, the most important verification path is:

1. local compose starts successfully
2. `/health` and `/ready` respond correctly
3. frontend loads and can create or join a lobby
4. guest and authenticated flows are both usable
5. E2E, smoke, and core/backend/frontend tests pass
6. VM-facing environment values are used for the university deployment

If something in this README conflicts with Swagger or the compose files, treat the current code and compose configuration as the source of truth.

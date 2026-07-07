import client from 'prom-client';

client.collectDefaultMetrics();

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status']
});

export const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_ms',
  help: 'HTTP request duration in ms',
  labelNames: ['method', 'route'],
  buckets: [5, 10, 25, 50, 100, 200, 500, 1000, 2000]
});

export const activePlayers = new client.Gauge({
  name: 'ludo_active_players',
  help: 'Currently active players'
});

export const activeGames = new client.Gauge({
  name: 'ludo_active_games',
  help: 'Currently active games in memory'
});

export const activeLobbies = new client.Gauge({
  name: 'ludo_active_lobbies',
  help: 'Currently active lobbies'
});

export const wsConnections = new client.Gauge({
  name: 'ludo_websocket_connections',
  help: 'Active WebSocket connections'
});

export const register = client.register;

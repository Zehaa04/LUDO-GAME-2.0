import { loadConfig } from "../src/config/env";

describe("loadConfig", () => {
  it("loads required database settings and optional runtime settings", () => {
    const config = loadConfig({
      DATABASE_URL: "postgresql://main",
      GAME_DATABASE_URL: "postgresql://game",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173, https://example.test",
      NODE_ENV: "production",
      SHUTDOWN_TIMEOUT_MS: "5000",
    });

    expect(config).toEqual({
      port: 4000,
      databaseUrl: "postgresql://main",
      gameDatabaseUrl: "postgresql://game",
      corsOrigins: ["http://localhost:5173", "https://example.test"],
      isProduction: true,
      shutdownTimeoutMs: 5000,
    });
  });

  it("fails fast when a database URL is missing", () => {
    expect(() => loadConfig({ GAME_DATABASE_URL: "postgresql://game" })).toThrow(
      "Missing required environment variable: DATABASE_URL"
    );
  });
});

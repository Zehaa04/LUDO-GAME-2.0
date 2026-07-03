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

  it("uses safe defaults for optional runtime settings outside production", () => {
    expect(loadConfig({
      DATABASE_URL: "postgresql://main",
      GAME_DATABASE_URL: "postgresql://game",
      NODE_ENV: "development",
    })).toEqual({
      port: 3000,
      databaseUrl: "postgresql://main",
      gameDatabaseUrl: "postgresql://game",
      corsOrigins: undefined,
      isProduction: false,
      shutdownTimeoutMs: 10000,
    });
  });

  it("fails fast when GAME_DATABASE_URL is missing", () => {
    expect(() => loadConfig({ DATABASE_URL: "postgresql://main" })).toThrow(
      "Missing required environment variable: GAME_DATABASE_URL"
    );
  });

  it.each(["0", "-1", "2.5", "not-a-number", ""])(
    "rejects invalid PORT value %p",
    (port) => {
      expect(() => loadConfig({
        DATABASE_URL: "postgresql://main",
        GAME_DATABASE_URL: "postgresql://game",
        PORT: port,
      })).toThrow(`Invalid PORT: ${port}`);
    }
  );

  it("preserves database URL strings for Prisma instead of trying to parse them", () => {
    const config = loadConfig({
      DATABASE_URL: "not-a-url-but-prisma-will-validate-it",
      GAME_DATABASE_URL: "also-not-a-url",
    });

    expect(config.databaseUrl).toBe("not-a-url-but-prisma-will-validate-it");
    expect(config.gameDatabaseUrl).toBe("also-not-a-url");
  });

  it.each(["0", "-1", "1.5", "not-a-number", ""])(
    "rejects invalid shutdown timeout value %p",
    (shutdownTimeout) => {
      expect(() => loadConfig({
        DATABASE_URL: "postgresql://main",
        GAME_DATABASE_URL: "postgresql://game",
        SHUTDOWN_TIMEOUT_MS: shutdownTimeout,
      })).toThrow(`Invalid SHUTDOWN_TIMEOUT_MS: ${shutdownTimeout}`);
    }
  );

  it("removes blank CORS entries and treats an all-blank list as unset", () => {
    expect(loadConfig({
      DATABASE_URL: "postgresql://main",
      GAME_DATABASE_URL: "postgresql://game",
      CORS_ORIGIN: " , http://localhost:5173, , https://example.test, ",
    }).corsOrigins).toEqual(["http://localhost:5173", "https://example.test"]);

    expect(loadConfig({
      DATABASE_URL: "postgresql://main",
      GAME_DATABASE_URL: "postgresql://game",
      CORS_ORIGIN: " , , ",
    }).corsOrigins).toBeUndefined();
  });

  it.each([undefined, "development", "test", "Production"])(
    "does not enable production mode for NODE_ENV=%p",
    (nodeEnv) => {
      expect(loadConfig({
        DATABASE_URL: "postgresql://main",
        GAME_DATABASE_URL: "postgresql://game",
        NODE_ENV: nodeEnv,
      }).isProduction).toBe(false);
    }
  );
});

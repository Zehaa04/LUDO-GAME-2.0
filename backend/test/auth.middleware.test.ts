import { createHmac, generateKeyPairSync, sign as signData } from "crypto";
import express, { type Request } from "express";
import request from "supertest";

const mockExpressJwtSecret = jest.fn();

jest.mock("jwks-rsa", () => ({
  __esModule: true,
  default: {
    expressJwtSecret: (...args: unknown[]) => mockExpressJwtSecret(...args),
  },
}));

const originalAuthEnvironment = {
  JWT_SECRET: process.env.JWT_SECRET,
  KEYCLOAK_URL: process.env.KEYCLOAK_URL,
  KEYCLOAK_REALM: process.env.KEYCLOAK_REALM,
  KEYCLOAK_ISSUER: process.env.KEYCLOAK_ISSUER,
  KEYCLOAK_JWKS_URI: process.env.KEYCLOAK_JWKS_URI,
};

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

const unsignedToken = (algorithm: "HS256" | "RS256", payload: object) => {
  const header = encode({ alg: algorithm, typ: "JWT" });
  return `${header}.${encode(payload)}`;
};

const signHs256 = (payload: object, secret: string) => {
  const data = unsignedToken("HS256", payload);
  const signature = createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${signature}`;
};

const signRs256 = (payload: object, privateKey: string) => {
  const data = unsignedToken("RS256", payload);
  const signature = signData("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url");
  return `${data}.${signature}`;
};

const restoreEnvironmentValue = (
  key: keyof typeof originalAuthEnvironment,
  value: string | undefined,
) => {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
};

const loadAuthMiddleware = () => {
  jest.resetModules();
  return require("../src/middleware/auth") as typeof import("../src/middleware/auth");
};

const buildTestApp = () => {
  const { checkJwt, requireAuth } = loadAuthMiddleware();
  const app = express();

  app.get("/optional", checkJwt, (req: Request, res) => {
    res.json({ auth: (req as Request & { auth?: unknown }).auth ?? null });
  });
  app.get("/required", requireAuth, (req: Request, res) => {
    res.json({ auth: (req as Request & { auth?: unknown }).auth ?? null });
  });

  return app;
};

describe("HARD-013 real authentication middleware", () => {
  const testSecret = "hard-013-test-secret-with-sufficient-length";
  const now = () => Math.floor(Date.now() / 1000);

  beforeEach(() => {
    mockExpressJwtSecret.mockReset();
    process.env.JWT_SECRET = testSecret;
    process.env.KEYCLOAK_ISSUER = "https://auth.example.test/realms/isep-01";
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalAuthEnvironment)) {
      restoreEnvironmentValue(
        key as keyof typeof originalAuthEnvironment,
        value,
      );
    }
    jest.resetModules();
  });

  it("allows an optional route to continue anonymously when no token is supplied", async () => {
    const response = await request(buildTestApp()).get("/optional");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ auth: null });
  });

  it("rejects a required route with stable JSON when no token is supplied", async () => {
    const response = await request(buildTestApp()).get("/required");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Authentication required" });
  });

  it("authenticates a valid HS256 token through the configured test secret path", async () => {
    const token = signHs256({ sub: "test-user", exp: now() + 60 }, testSecret);
    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.auth).toEqual(expect.objectContaining({ sub: "test-user" }));
  });

  it("authenticates a valid token from the httpOnly cookie", async () => {
    const token = signHs256({ sub: "cookie-user", exp: now() + 60 }, testSecret);
    const response = await request(buildTestApp())
      .get("/required")
      .set("Cookie", `ludo_access_token=${token}`);

    expect(response.status).toBe(200);
    expect(response.body.auth).toEqual(expect.objectContaining({ sub: "cookie-user" }));
  });

  it("rejects a malformed bearer token", async () => {
    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", "Bearer invalid.token.value");

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Authentication required" });
  });

  it("rejects an expired HS256 token", async () => {
    const token = signHs256({ sub: "test-user", exp: now() - 60 }, testSecret);
    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(401);
  });

  it("rejects an HS256 token signed with the wrong secret", async () => {
    const token = signHs256({ sub: "test-user", exp: now() + 60 }, "wrong-secret");
    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(401);
  });

  it("authenticates a valid RS256 token returned through the JWKS key provider", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    delete process.env.JWT_SECRET;
    mockExpressJwtSecret.mockReturnValue(async () => publicKey);
    const issuer = process.env.KEYCLOAK_ISSUER as string;
    const token = signRs256({ sub: "keycloak-user", iss: issuer, exp: now() + 60 }, privateKey);

    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.auth).toEqual(
      expect.objectContaining({ sub: "keycloak-user", iss: issuer }),
    );
  });

  it("rejects a validly signed RS256 token from the wrong issuer", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    delete process.env.JWT_SECRET;
    mockExpressJwtSecret.mockReturnValue(async () => publicKey);
    const token = signRs256(
      { sub: "keycloak-user", iss: "https://auth.example.test/realms/wrong", exp: now() + 60 },
      privateKey,
    );

    const response = await request(buildTestApp())
      .get("/required")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Authentication required" });
  });
});

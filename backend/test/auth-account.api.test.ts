import express from "express";
import request from "supertest";
import { AuthController } from "../src/controllers/AuthController";
import { AccountController } from "../src/controllers/AccountController";
import { AuthSessionService } from "../src/application/services/AuthSessionService";
import { DeleteAccountUseCase } from "../src/application/services/usecases/DeleteAccountUseCase";
import { IAuthSessionProvider } from "../src/ports/IAuthSessionProvider";
import { IIdentityAdmin } from "../src/ports/IIdentityAdmin";
import { IPlayerDeletionRepository } from "../src/ports/IPlayerDeletionRepository";

const tokens = {
  accessToken: "access-token",
  refreshToken: "refresh-token",
  idToken: "id-token",
  expiresIn: 300,
  refreshExpiresIn: 604800,
};

describe("authentication and account controllers", () => {
  it("exchanges a callback code and stores tokens only in httpOnly cookies", async () => {
    const provider: jest.Mocked<IAuthSessionProvider> = {
      exchangeCode: jest.fn().mockResolvedValue(tokens),
      refresh: jest.fn(),
      createLogoutUrl: jest.fn(),
    };
    const controller = new AuthController(
      new AuthSessionService(provider),
      "http://localhost:5173",
      false,
    );
    const app = express();
    app.use(express.json());
    app.post("/callback", controller.callback.bind(controller));

    const response = await request(app).post("/callback").send({
      code: "code",
      codeVerifier: "v".repeat(43),
      redirectUri: "http://localhost:5173/auth/callback",
    });

    expect(response.status).toBe(204);
    const cookies = response.headers["set-cookie"] as unknown as string[];
    expect(cookies).toEqual(expect.arrayContaining([
      expect.stringContaining("ludo_access_token=access-token"),
      expect.stringContaining("ludo_refresh_token=refresh-token"),
    ]));
    expect(cookies.every((cookie) => cookie.includes("HttpOnly"))).toBe(true);
  });

  it("refreshes tokens from the refresh cookie", async () => {
    const provider: jest.Mocked<IAuthSessionProvider> = {
      exchangeCode: jest.fn(),
      refresh: jest.fn().mockResolvedValue(tokens),
      createLogoutUrl: jest.fn(),
    };
    const controller = new AuthController(
      new AuthSessionService(provider),
      "http://localhost:5173",
      false,
    );
    const app = express();
    app.post("/refresh", controller.refresh.bind(controller));

    const response = await request(app)
      .post("/refresh")
      .set("Cookie", "ludo_refresh_token=stored-refresh");

    expect(response.status).toBe(204);
    expect(provider.refresh).toHaveBeenCalledWith("stored-refresh");
  });

  it("deletes the database player and Keycloak identity", async () => {
    const playerRepository = {
      deleteById: jest.fn().mockResolvedValue(undefined),
    } as jest.Mocked<IPlayerDeletionRepository>;
    const identityAdmin: jest.Mocked<IIdentityAdmin> = {
      deleteUser: jest.fn().mockResolvedValue(undefined),
    };
    const controller = new AccountController(
      new DeleteAccountUseCase(playerRepository, identityAdmin),
      false,
    );
    const app = express();
    app.delete("/account", (req, _res, next) => {
      (req as any).auth = { sub: "user-1" };
      next();
    }, controller.deleteAccount.bind(controller));

    const response = await request(app).delete("/account");

    expect(response.status).toBe(204);
    expect(playerRepository.deleteById).toHaveBeenCalledWith("user-1");
    expect(identityAdmin.deleteUser).toHaveBeenCalledWith("user-1");
  });
});

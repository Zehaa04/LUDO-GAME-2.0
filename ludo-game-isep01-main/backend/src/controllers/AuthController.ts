import { Request, Response } from "express";
import { z } from "zod";
import { AuthSessionService } from "../application/services/AuthSessionService";
import {
  ID_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  clearAuthCookies,
  readCookie,
  setAuthCookies,
} from "../middleware/authCookies";

const callbackSchema = z.object({
  code: z.string().min(1),
  codeVerifier: z.string().min(43).max(128),
  redirectUri: z.string().url(),
});

export class AuthController {
  constructor(
    private readonly authSessionService: AuthSessionService,
    private readonly frontendUrl: string,
    private readonly secureCookies: boolean,
  ) {}

  async callback(req: Request, res: Response): Promise<void> {
    const parsed = callbackSchema.safeParse(req.body);
    if (!parsed.success || parsed.data.redirectUri !== `${this.frontendUrl}/auth/callback`) {
      res.status(400).json({ error: "Invalid authentication callback" });
      return;
    }

    const tokens = await this.authSessionService.exchangeCode(
      parsed.data.code,
      parsed.data.codeVerifier,
      parsed.data.redirectUri,
    );
    setAuthCookies(res, tokens, this.secureCookies);
    res.status(204).send();
  }

  async refresh(req: Request, res: Response): Promise<void> {
    const refreshToken = readCookie(req, REFRESH_TOKEN_COOKIE);
    if (!refreshToken) {
      clearAuthCookies(res, this.secureCookies);
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    try {
      const tokens = await this.authSessionService.refresh(refreshToken);
      setAuthCookies(res, tokens, this.secureCookies);
      res.status(204).send();
    } catch {
      clearAuthCookies(res, this.secureCookies);
      res.status(401).json({ error: "Authentication required" });
    }
  }

  session(req: Request, res: Response): void {
    const auth = (req as any).auth;
    res.json({
      id: auth.sub,
      username: auth.preferred_username,
      name: auth.name,
      email: auth.email,
    });
  }

  logout(req: Request, res: Response): void {
    const idToken = readCookie(req, ID_TOKEN_COOKIE);
    const logoutUrl = this.authSessionService.createLogoutUrl(idToken, this.frontendUrl);
    clearAuthCookies(res, this.secureCookies);
    res.json({ logoutUrl });
  }
}

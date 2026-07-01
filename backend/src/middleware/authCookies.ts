import { Request, Response } from "express";
import { AuthTokens } from "../ports/IAuthSessionProvider";

export const ACCESS_TOKEN_COOKIE = "ludo_access_token";
export const REFRESH_TOKEN_COOKIE = "ludo_refresh_token";
export const ID_TOKEN_COOKIE = "ludo_id_token";

export const readCookie = (req: Request, name: string): string | undefined => {
  const cookies = req.headers.cookie?.split(";") ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    }
  }
  return undefined;
};

export const setAuthCookies = (res: Response, tokens: AuthTokens, secure: boolean) => {
  const options = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...options,
    maxAge: tokens.expiresIn * 1000,
  });
  if (tokens.refreshToken) {
    res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
      ...options,
      maxAge: (tokens.refreshExpiresIn ?? 604800) * 1000,
    });
  }
  if (tokens.idToken) {
    res.cookie(ID_TOKEN_COOKIE, tokens.idToken, {
      ...options,
      maxAge: (tokens.refreshExpiresIn ?? 604800) * 1000,
    });
  }
};

export const clearAuthCookies = (res: Response, secure: boolean) => {
  const options = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
  res.clearCookie(ACCESS_TOKEN_COOKIE, options);
  res.clearCookie(REFRESH_TOKEN_COOKIE, options);
  res.clearCookie(ID_TOKEN_COOKIE, options);
};

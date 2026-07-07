import { Request, Response, NextFunction } from "express";
import { expressjwt as jwt, GetVerificationKey } from "express-jwt";
import jwksRsa from "jwks-rsa";
import { ACCESS_TOKEN_COOKIE, readCookie } from "./authCookies";

const keycloakUrl = process.env.KEYCLOAK_URL || "http://192.168.64.139:8080";
const realm = process.env.KEYCLOAK_REALM || "isep-01";
const issuer =
  process.env.KEYCLOAK_ISSUER || `${keycloakUrl}/realms/${realm}`;
const jwksUri =
  process.env.KEYCLOAK_JWKS_URI ||
  `${keycloakUrl}/realms/${realm}/protocol/openid-connect/certs`;
const jwtSecret = process.env.JWT_SECRET;

const checkJwtStrict = jwt({
  secret: jwtSecret 
    ? jwtSecret 
    : jwksRsa.expressJwtSecret({
        cache: true,
        rateLimit: true,
        jwksUri,
      }) as GetVerificationKey,
  issuer: jwtSecret ? undefined : issuer,
  algorithms: jwtSecret ? ["HS256"] : ["RS256"],
  getToken: (req) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      return authHeader.slice(7);
    }
    return readCookie(req, ACCESS_TOKEN_COOKIE);
  },
});

export function checkJwt(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const cookieToken = readCookie(req, ACCESS_TOKEN_COOKIE);
  
  if ((!authHeader || !authHeader.startsWith("Bearer ")) && !cookieToken) {
    (req as any).auth = null;
    return next();
  }

  checkJwtStrict(req, res, next);
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  checkJwtStrict(req, res, (err) => {
    if (err) {
      return res.status(401).json({ error: "Authentication required" });
    }
    next();
  });
}

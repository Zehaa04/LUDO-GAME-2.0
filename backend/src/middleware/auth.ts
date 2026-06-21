import { Request, Response, NextFunction } from "express";
import { expressjwt as jwt } from "express-jwt";
import jwksRsa from "jwks-rsa";

const keycloakUrl = process.env.KEYCLOAK_URL || "http://localhost:8080";
const realm = process.env.KEYCLOAK_REALM || "isep-01";
const issuer =
  process.env.KEYCLOAK_ISSUER || `${keycloakUrl}/realms/${realm}`;
const jwksUri =
  process.env.KEYCLOAK_JWKS_URI ||
  `http://ludo-keycloak:8080/realms/${realm}/protocol/openid-connect/certs`;
const jwtSecret = process.env.JWT_SECRET;

const checkJwtStrict = jwt({
  secret: jwtSecret 
    ? jwtSecret 
    : jwksRsa.expressJwtSecret({
        cache: true,
        rateLimit: true,
        jwksUri,
      }),
  issuer: jwtSecret ? undefined : issuer,
  algorithms: jwtSecret ? ["HS256"] : ["RS256"],
});

export function checkJwt(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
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

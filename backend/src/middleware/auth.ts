import type { GetVerificationKey } from "express-jwt";
import type { Secret } from "jsonwebtoken";
import { expressjwt as jwt } from "express-jwt";
import jwksRsa from "jwks-rsa";

const keycloakUrl = process.env.KEYCLOAK_URL || "http://localhost:8080";
const realm = process.env.KEYCLOAK_REALM || "isep-01";
const issuer =
  process.env.KEYCLOAK_ISSUER || `${keycloakUrl}/realms/${realm}`;
const jwksUri =
  process.env.KEYCLOAK_JWKS_URI ||
  `http://ludo-keycloak:8080/realms/${realm}/protocol/openid-connect/certs`;

export const checkJwt = jwt({
  secret: jwksRsa.expressJwtSecret({
    cache: true,
    rateLimit: true,
    jwksUri,
  }) as unknown as Secret | GetVerificationKey,
  issuer,
  algorithms: ["RS256"],
});

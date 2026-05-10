import { expressjwt as jwt } from "express-jwt";
import jwksRsa from "jwks-rsa";

const issuer = `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}`;

export const checkJwt = jwt({
  secret: jwksRsa.expressJwtSecret({
    cache: true,
    rateLimit: true,
    jwksUri: "http://ludo-keycloak:8080/realms/isep-01/protocol/openid-connect/certs",
  }),
  issuer,
  algorithms: ["RS256"],
});
import { AuthTokens, IAuthSessionProvider } from "../../../ports/IAuthSessionProvider";

interface KeycloakTokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  refresh_expires_in?: number;
}

export class KeycloakSessionAdapter implements IAuthSessionProvider {
  private readonly realmUrl: string;

  constructor(
    keycloakUrl: string,
    realm: string,
    private readonly clientId: string,
  ) {
    this.realmUrl = `${keycloakUrl.replace(/\/$/, "")}/realms/${realm}`;
  }

  async exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<AuthTokens> {
    return this.requestTokens(new URLSearchParams({
      grant_type: "authorization_code",
      client_id: this.clientId,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }));
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    return this.requestTokens(new URLSearchParams({
      grant_type: "refresh_token",
      client_id: this.clientId,
      refresh_token: refreshToken,
    }));
  }

  createLogoutUrl(idToken: string | undefined, redirectUri: string): string {
    const url = new URL(`${this.realmUrl}/protocol/openid-connect/logout`);
    url.searchParams.set("client_id", this.clientId);
    url.searchParams.set("post_logout_redirect_uri", redirectUri);
    if (idToken) {
      url.searchParams.set("id_token_hint", idToken);
    }
    return url.toString();
  }

  private async requestTokens(body: URLSearchParams): Promise<AuthTokens> {
    const response = await fetch(`${this.realmUrl}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!response.ok) {
      throw new Error(`Keycloak token request failed with status ${response.status}`);
    }

    const tokens = (await response.json()) as KeycloakTokenResponse;
    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token,
      expiresIn: tokens.expires_in ?? 300,
      refreshExpiresIn: tokens.refresh_expires_in,
    };
  }
}

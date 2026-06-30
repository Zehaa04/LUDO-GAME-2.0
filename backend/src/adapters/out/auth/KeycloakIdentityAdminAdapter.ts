import { IIdentityAdmin } from "../../../ports/IIdentityAdmin";

interface AdminTokenResponse {
  access_token: string;
}

export class KeycloakIdentityAdminAdapter implements IIdentityAdmin {
  private readonly baseUrl: string;

  constructor(
    keycloakUrl: string,
    private readonly realm: string,
    private readonly clientId: string | undefined,
    private readonly clientSecret: string | undefined,
  ) {
    this.baseUrl = keycloakUrl.replace(/\/$/, "");
  }

  async deleteUser(userId: string): Promise<void> {
    if (!this.clientId || !this.clientSecret) {
      throw new Error("Keycloak account deletion is not configured");
    }

    const accessToken = await this.getAdminToken();
    const response = await fetch(
      `${this.baseUrl}/admin/realms/${this.realm}/users/${encodeURIComponent(userId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    if (!response.ok && response.status !== 404) {
      throw new Error(`Keycloak account deletion failed with status ${response.status}`);
    }
  }

  private async getAdminToken(): Promise<string> {
    const response = await fetch(
      `${this.baseUrl}/realms/${this.realm}/protocol/openid-connect/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: this.clientId as string,
          client_secret: this.clientSecret as string,
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`Keycloak admin authentication failed with status ${response.status}`);
    }

    const token = (await response.json()) as AdminTokenResponse;
    return token.access_token;
  }
}

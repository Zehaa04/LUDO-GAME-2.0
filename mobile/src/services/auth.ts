import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';

/**
 * Keycloak Auth Service
 * @remarks OAuth2 Code Flow, Realm 'isep-01'
 * !!!: Backend muss Client 'backend' mit Public Access konfigurieren
 */
const KEYCLOAK_URL = process.env.EXPO_PUBLIC_KEYCLOAK_URL || 'http://localhost:8080';
const REALM = process.env.EXPO_PUBLIC_KEYCLOAK_REALM || 'isep-01';
const CLIENT_ID = process.env.EXPO_PUBLIC_KEYCLOAK_CLIENT_ID || 'backend';

const TOKEN_URL = `${KEYCLOAK_URL}/realms/${REALM}/protocol/openid-connect/token`;

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

class AuthService {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private userId: string | null = null;

  async login(): Promise<boolean> {
    WebBrowser.maybeCompleteAuthSession();
    
    const redirectUri = AuthSession.makeRedirectUri({
      scheme: 'ludo',
      path: 'auth/callback',
    });

    const authRequest = new AuthSession.AuthRequest({
      clientId: CLIENT_ID,
      redirectUri,
      scopes: ['openid', 'profile'],
      responseType: 'code',
    });

    const result = await authRequest.promptAsync({
      authEndpoint: `${KEYCLOAK_URL}/realms/${REALM}/protocol/openid-connect/auth`,
      tokenEndpoint: TOKEN_URL,
    });

    if (result.type === 'success' && result.params.code) {
      return await this.exchangeCodeForToken(result.params.code, redirectUri);
    }
    return false;
  }

  private async exchangeCodeForToken(code: string, redirectUri: string): Promise<boolean> {
    try {
      const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          client_id: CLIENT_ID,
          redirect_uri: redirectUri,
        }).toString(),
      });

      const data: TokenResponse = await response.json();
      this.accessToken = data.access_token;
      this.refreshToken = data.refresh_token;
      
      // Extract user ID from token (simple decode)
      const payload = JSON.parse(atob(this.accessToken!.split('.')[1]));
      this.userId = payload.sub;
      
      return true;
    } catch (error) {
      console.error('[Auth] Token exchange failed:', error);
      return false;
    }
  }

  async refreshAccessToken(): Promise<boolean> {
    if (!this.refreshToken) return false;
    
    try {
      const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: this.refreshToken,
          client_id: CLIENT_ID,
        }).toString(),
      });

      const data: TokenResponse = await response.json();
      this.accessToken = data.access_token;
      this.refreshToken = data.refresh_token;
      return true;
    } catch (error) {
      return false;
    }
  }

  logout(): void {
    this.accessToken = null;
    this.refreshToken = null;
    this.userId = null;
  }

  getAccessToken(): string | null { return this.accessToken; }
  getUserId(): string | null { return this.userId; }
  isAuthenticated(): boolean { return !!this.accessToken; }
}

export const authService = new AuthService();
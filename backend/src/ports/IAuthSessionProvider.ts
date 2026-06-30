export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresIn: number;
  refreshExpiresIn?: number;
}

export interface IAuthSessionProvider {
  exchangeCode(code: string, codeVerifier: string, redirectUri: string): Promise<AuthTokens>;
  refresh(refreshToken: string): Promise<AuthTokens>;
  createLogoutUrl(idToken: string | undefined, redirectUri: string): string;
}

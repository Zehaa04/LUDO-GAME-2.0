import { IAuthSessionProvider } from "../../ports/IAuthSessionProvider";

export class AuthSessionService {
  constructor(private readonly sessionProvider: IAuthSessionProvider) {}

  exchangeCode(code: string, codeVerifier: string, redirectUri: string) {
    return this.sessionProvider.exchangeCode(code, codeVerifier, redirectUri);
  }

  refresh(refreshToken: string) {
    return this.sessionProvider.refresh(refreshToken);
  }

  createLogoutUrl(idToken: string | undefined, redirectUri: string) {
    return this.sessionProvider.createLogoutUrl(idToken, redirectUri);
  }
}

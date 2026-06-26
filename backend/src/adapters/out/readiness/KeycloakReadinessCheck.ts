import { IReadinessCheck, ReadinessCheckResult } from "../../../ports/IReadinessCheck";

export class KeycloakReadinessCheck implements IReadinessCheck{
  readonly name: string;

  constructor(
    name: string,
    private readonly keycloakUrl: string,
  ) {
    this.name = name;
  }

  async check(): Promise<ReadinessCheckResult> {
    try {
      const start    = Date.now();
      const realm    = process.env.KEYCLOAK_REALM ?? "isep-01"; 
      const response = await fetch(`${this.keycloakUrl}/realms/${realm}`, {
        signal: AbortSignal.timeout(3000),
      });
      return {
        name:      this.name,
        status:    response.ok ? "ok" : "error",
        message: response.ok ? `Keycloak reachable` : `HTTP ${response.status}`,      
      };
    } catch (err: any) {
      return {
        name:   this.name,
        status: "error",
        message:  err.message,
      };
    }
  }
}
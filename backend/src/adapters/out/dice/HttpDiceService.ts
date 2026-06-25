import { IDiceService } from "@core/ports/IDiceService";

/**
 * HTTP adapter for the dice microservice.
 * Implements IDiceService by calling POST /api/v1/dice/roll.
 * Falls back to a local random value if the microservice is unreachable,
 * so the game can continue even when dice-service is down.
 *
 * Base URL is read from DICE_SERVICE_URL env variable (default: http://dice-service:3005).
 */
export class HttpDiceService implements IDiceService {
  private readonly rollUrl: string;

  constructor(baseUrl?: string) {
    const base = baseUrl ?? process.env.DICE_SERVICE_URL ?? "http://dice-service:3005";
    this.rollUrl = `${base}/api/v1/dice/roll`;
  }

  async roll(): Promise<number> {
    try {
      const response = await fetch(this.rollUrl, { method: "GET" });
      if (!response.ok) {
        throw new Error(`Dice service responded ${response.status}`);
      }
      const data = (await response.json()) as { value: number };
      if (!Number.isInteger(data.value) || data.value < 1 || data.value > 6) {
        throw new Error(`Dice service returned invalid value ${data.value}`);
      }
      return data.value;
    } catch (error) {
      console.warn("[HttpDiceService] Microservice unavailable, using local fallback:", error);
      return Math.floor(Math.random() * 6) + 1;
    }
  }
}

import { IDiceService } from "@core/ports/IDiceService";

/**
 * Local dice adapter (fallback).
 * Implements IDiceService using Math.random() — no HTTP call needed.
 * Used when the dice microservice is not configured or unreachable.
 */
export class DiceAdapter implements IDiceService {
  async roll(): Promise<number> {
    return Math.floor(Math.random() * 6) + 1;
  }
}

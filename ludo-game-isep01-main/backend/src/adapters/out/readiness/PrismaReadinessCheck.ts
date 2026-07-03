import { IReadinessCheck, ReadinessCheckResult } from "../../../ports/IReadinessCheck";

interface PrismaPingClient {
  $queryRawUnsafe(query: string): Promise<unknown>;
}

export class PrismaReadinessCheck implements IReadinessCheck {
  constructor(
    public readonly name: string,
    private readonly client: PrismaPingClient
  ) {}

  async check(): Promise<ReadinessCheckResult> {
    try {
      await this.client.$queryRawUnsafe("SELECT 1");
      return { name: this.name, status: "ok" };
    } catch (error) {
      return {
        name: this.name,
        status: "error",
        message: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }
}

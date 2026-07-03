import { IReadinessCheck, ReadinessCheckResult } from "../../ports/IReadinessCheck";

export interface ReadinessReport {
  status: "ready" | "not_ready";
  checks: ReadinessCheckResult[];
}

export class ReadinessService {
  constructor(private readonly checks: IReadinessCheck[]) {}

  addCheck(check: IReadinessCheck): void {
    this.checks.push(check);
  }

  async getReadiness(): Promise<ReadinessReport> {
    const checks = await Promise.all(this.checks.map((check) => check.check()));
    const status = checks.every((check) => check.status === "ok") ? "ready" : "not_ready";

    return { status, checks };
  }
}

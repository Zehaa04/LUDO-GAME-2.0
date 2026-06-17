export type ReadinessStatus = "ok" | "error";

export interface ReadinessCheckResult {
  name: string;
  status: ReadinessStatus;
  message?: string;
}

export interface IReadinessCheck {
  name: string;
  check(): Promise<ReadinessCheckResult>;
}

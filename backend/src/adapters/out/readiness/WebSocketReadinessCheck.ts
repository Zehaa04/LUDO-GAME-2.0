import { Server } from "socket.io";
import { IReadinessCheck, ReadinessCheckResult } from "../../../ports/IReadinessCheck";

export class WebSocketReadinessCheck implements IReadinessCheck {
  readonly name: string;

  constructor(
    name: string,
    private readonly io: Server,
  ) {
    this.name = name;
  }

  async check(): Promise<ReadinessCheckResult> {
    try {
      const connectedClients = this.io.engine.clientsCount;
      return {
        name:             this.name,
        status:           "ok",
        message:          `Connected clients: ${connectedClients}`,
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
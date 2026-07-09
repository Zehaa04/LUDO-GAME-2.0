import { Server } from "socket.io";
import type { GameState } from "@core/game.types";
import type { IGameRealtimePublisher } from "../../../ports/IGameRealtimePublisher";
import { getGameRoom } from "../../in/realtime/configureRealtimeServer";

export class SocketGameRealtimePublisher implements IGameRealtimePublisher {
  private io?: Server;

  bind(io: Server): void {
    this.io = io;
  }

  gameCreated(game: GameState): void {
    this.io?.emit("game:created", game);
    this.io?.to(getGameRoom(game.id)).emit("game:updated", game);
  }

  gameUpdated(game: GameState): void {
    this.io?.emit("game:updated", game);
    this.io?.to(getGameRoom(game.id)).emit("game:updated", game);
  }

  gameAction(gameId: string, eventType: string, payload: object): void {
    this.io?.to(getGameRoom(gameId)).emit("game:event", {
      type: eventType,
      gameId,
      ...payload,
    });
  }
}

// backend/src/adapters/in/SocketAdapter.ts

import { Server, Socket }    from "socket.io";
import { Game, GameConfig }  from "../../../../core/models/Game";
import { IDiceService }      from "../../../../core/ports/IDiceService";
import { IGameRepository }   from "../../../../core/ports/IGameRepository";
import { MoveRequest }       from "../../../../core/models/Move";
import { GameFormat, Mode }  from "../../../../core/models/types";

export class SocketAdapter {

  // Active game instances — keyed by gameId
  // Lives here — no separate GameService needed for this
  private readonly activeGames = new Map<string, Game>();

  constructor(
    private readonly io:             Server,
    private readonly diceService:    IDiceService,
    private readonly gameRepository: IGameRepository,
  ) {}

  public registerEvents(socket: Socket): void {

    // ------------------------------------------------------------------
    // Frontend emits "create_game" with full lobby config
    // ------------------------------------------------------------------
    socket.on("create_game", async (config: GameConfig) => {
      try {
        const game = new Game(config, this.diceService, this.gameRepository);
        await this.gameRepository.saveInitialState(
          game.getSnapshot(),
          config.gameFormat,
          config.level,
          config.mode,
        );
        this.activeGames.set(game.gameId, game);
        socket.join(game.gameId);
        socket.emit("game_created", { gameId: game.gameId });
      } catch (err: any) {
        socket.emit("error", { reason: err.message });
      }
    });

    // ------------------------------------------------------------------
    // Frontend emits "join_game" on connect or reconnect
    // ------------------------------------------------------------------
    socket.on("join_game", async (gameId: string) => {
      const game = this.activeGames.get(gameId);

      if (!game) {
        // Game not in memory — try loading from DB (reconnect after crash)
        const snapshot = await this.gameRepository.loadLatestState(gameId);
        if (!snapshot) {
          socket.emit("error", { reason: "GAME_NOT_FOUND" });
          return;
        }
        socket.join(gameId);
        socket.emit("game_state", snapshot);
        return;
      }

      socket.join(gameId);
      socket.emit("game_state", game.getSnapshot());
    });

    // ------------------------------------------------------------------
    // Frontend emits "roll_dice" when player clicks roll
    // ------------------------------------------------------------------
    socket.on("roll_dice", async (gameId: string, playerName: string) => {
      const game = this.activeGames.get(gameId);
      if (!game) { socket.emit("error", { reason: "GAME_NOT_FOUND" }); return; }

      if (game.isEnded()) {
        socket.emit("error", { reason: "GAME_ALREADY_ENDED" });
        return;
      }

      try {
        const diceValue = await game.rollDice(playerName);
        // Broadcast to ALL players in this game room
        this.io.to(gameId).emit("dice_rolled", {
          playerName,
          diceValue,
          snapshot: game.getSnapshot(), // full state so all clients stay in sync
        });
      } catch (err: any) {
        // e.g. not your turn, game ended
        socket.emit("error", { reason: err.message });
      }
    });

    // ------------------------------------------------------------------
    // Frontend emits "move_piece" when player selects a piece
    // ------------------------------------------------------------------
    socket.on("move_piece", async (gameId: string, request: MoveRequest) => {
      const game = this.activeGames.get(gameId);
      if (!game) { socket.emit("error", { reason: "GAME_NOT_FOUND" }); return; }

      if (game.isEnded()) {
        socket.emit("error", { reason: "GAME_ALREADY_ENDED" });
        return;
      }

      try {
        const result = await game.handleMoveRequest(request);

        if (!result.valid) {
          // Only the moving player gets the rejection
          // Other players' boards are unchanged — no broadcast needed
          socket.emit("move_rejected", {
            reason:   result.reason,
            snapshot: game.getSnapshot(), // resync just in case
          });
          return;
        }

        // Broadcast full result to ALL players in the room
        this.io.to(gameId).emit("move_accepted", {
          delta:    result.delta,
          snapshot: result.snapshot,
        });

        // If game ended — notify all players and clean up
        if (game.isEnded()) {
          this.io.to(gameId).emit("game_over", {
            winnerId: result.snapshot?.winnerId,
            scores:   game.getFinalScores(),
          });
          this.activeGames.delete(gameId);
        }

      } catch (err: any) {
        socket.emit("error", { reason: err.message });
      }
    });

    socket.on("skip_move", async (gameId: string, playerName: string) => {

      const game = this.activeGames.get(gameId);
      if (!game) {
        socket.emit("error", { reason: "GAME_NOT_FOUND" });
        return;
      }

      if (game.isEnded()) {
        socket.emit("error", { reason: "GAME_ALREADY_ENDED" });
        return;
      }

      if (typeof playerName !== "string" || playerName.trim() === "") {
        socket.emit("error", { reason: "INVALID_PLAYER_NAME" });
        return;
      }

      if (typeof gameId !== "string" || gameId.trim() === "") {
        socket.emit("error", { reason: "INVALID_GAME_ID" });
        return;
      }

      try {
        const snapshot = game.skipMove(playerName);

        // Only the skipping player's socket gets skip confirmation
        socket.emit("move_skipped", {
          playerName,
          snapshot,
        });

        // Broadcast updated state to ALL players in the room
        // so everyone sees the turn has advanced
        this.io.to(gameId).emit("game_state", snapshot);

      } catch (err: any) {
        // Covers:
        // — Not your turn
        // — Dice not rolled yet
        // — Valid move exists (cannot skip)
        socket.emit("error", { reason: err.message });
      }
    });
    // ------------------------------------------------------------------
    // Frontend emits "get_state" — explicit state request
    // Useful for spectators or manual resync
    // ------------------------------------------------------------------
    socket.on("get_state", (gameId: string) => {
      const game = this.activeGames.get(gameId);
      if (!game) { socket.emit("error", { reason: "GAME_NOT_FOUND" }); return; }
      socket.emit("game_state", game.getSnapshot());
    });

    // ------------------------------------------------------------------
    // Player disconnects mid-game
    // ------------------------------------------------------------------
    socket.on("disconnect", () => {
      // TODO: decide with team —
      // Option A: pause game, wait for reconnect (timeout)
      // Option B: replace disconnected player with AI
      // Option C: end game immediately
      // For now just log
      console.log(`Socket ${socket.id} disconnected`);
    });
  }
}
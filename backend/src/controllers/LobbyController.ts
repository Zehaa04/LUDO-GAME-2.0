import { Request, Response } from "express";
import { z } from "zod";
import { LobbyService } from "../application/services/LobbyService";
import { ILobbyRealtimePublisher } from "../ports/ILobbyRealtimePublisher";

// ── Zod schemas ──────────────────────────────────────────────────────────────

const createLobbySchema = z.object({
  hostName: z.string().min(1).max(50),
  level: z.number().int().min(0).max(4).optional().default(0),
});

const joinLobbySchema = z.object({
  playerName: z.string().min(1).max(50),
});

const kickPlayerSchema = z.object({
  /** ID of the admin (host) performing the kick */
  adminId: z.string().min(1).optional(),
});

const startLobbySchema = z.object({
  adminId: z.string().min(1).optional(),
});

const deleteLobbySchema = z.object({
  adminId: z.string().min(1).optional(),
});

const addBotSchema = z.object({
  adminId: z.string().min(1).optional(),
  playerName: z.string().min(1).optional(),
});

const getAuthenticatedIdentity = (req: Request) => {
  const auth = (req as any).auth;
  if (!auth?.sub) return null;

  return {
    id: auth.sub as string,
    name: (auth.preferred_username || auth.name || auth.email || "Player") as string,
  };
};

const getActorId = (req: Request, fallback?: string) =>
  getAuthenticatedIdentity(req)?.id || fallback;

// ── Controller ───────────────────────────────────────────────────────────────

/**
 * REST controller for lobby management endpoints.
 * All methods must be used via asyncHandler in the app router.
 */
export class LobbyController {
  constructor(
    private readonly lobbyService: LobbyService,
    private readonly realtimePublisher?: ILobbyRealtimePublisher,
  ) {}

  /**
   * POST /api/lobby
   * Body: { hostName: string, level?: 0-4 }
   */
  async createLobby(req: Request, res: Response): Promise<void> {
    const parsed = createLobbySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    const identity = getAuthenticatedIdentity(req);
    
    const lobby = await this.lobbyService.createLobby(
      identity?.name || parsed.data.hostName,
      parsed.data.level,
      identity?.id,
    );
    res.status(201).json(lobby);
  }

  /**
   * GET /api/lobby/:code
   * @param code - 5-character alphanumeric lobby code (e.g., "A7K9B")
   */
  async getLobbyByCode(req: Request, res: Response): Promise<void> {
    const lobby = await this.lobbyService.getLobbyByCode(req.params.code);
    if (!lobby) {
      res.status(404).json({ error: "Lobby not found" });
      return;
    }
    res.json(lobby);
  }

  /**
   * POST /api/lobby/:code/join
   * @param code - 5-character alphanumeric lobby code (e.g., "X7M9Q")
   * Body: { playerName: string }
   */
  async joinLobby(req: Request, res: Response): Promise<void> {
    const parsed = joinLobbySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    const identity = getAuthenticatedIdentity(req);

    try {
      const lobby = await this.lobbyService.joinLobby(
        req.params.code,
        identity?.name || parsed.data.playerName,
        identity?.id,
      );
      this.realtimePublisher?.lobbyUpdated(lobby);
      res.json(lobby);
    } catch (err: any) {
      if (err.message === "Lobby not found") {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err.message === "Lobby is full" || err.message.includes("already")) {
        res.status(409).json({ error: err.message });
        return;
      }
      if (err.message === "Lobby is not accepting players") {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  }

  /**
   * DELETE /api/lobby/:id/player/:playerId
   * Body: { adminId: string }
   */
  async kickPlayer(req: Request, res: Response): Promise<void> {
    const parsed = kickPlayerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }
    const adminId = getActorId(req, parsed.data.adminId);
    if (!adminId) {
      res.status(400).json({ error: "Validation error" });
      return;
    }

    try {
      const lobby = await this.lobbyService.kickPlayer(
        req.params.id,
        req.params.playerId,
        adminId,
      );
      this.realtimePublisher?.lobbyUpdated(lobby);
      res.json(lobby);
    } catch (err: any) {
      if (
        err.message === "Lobby not found" ||
        err.message === "Player not found in lobby"
      ) {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err.message.includes("Only host") || err.message.includes("Cannot kick")) {
        res.status(403).json({ error: err.message });
        return;
      }
      throw err;
    }
  }

  /**
   * POST /api/lobby/:id/start
   * Body: { adminId: string }
   */
  async startLobby(req: Request, res: Response): Promise<void> {
    const parsed = startLobbySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }
    const adminId = getActorId(req, parsed.data.adminId);
    if (!adminId) {
      res.status(400).json({ error: "Validation error" });
      return;
    }

    try {
      const game = await this.lobbyService.startLobby(
        req.params.id,
        adminId,
      );
      if (this.realtimePublisher) {
        const lobby = await this.lobbyService.getLobbyById(req.params.id);
        if (lobby) {
          this.realtimePublisher.lobbyUpdated(lobby);
        }
      }
      res.status(201).json(game);
    } catch (err: any) {
      if (err.message === "Lobby not found") {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err.message.includes("Only host") || err.message.includes("waiting state")) {
        res.status(403).json({ error: err.message });
        return;
      }
      if (err.message.includes("at least 2")) {
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }
  }

  /**
   * DELETE /api/lobby/:id
   * Body: { adminId: string }
   */
  async deleteLobby(req: Request, res: Response): Promise<void> {
    const parsed = deleteLobbySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }
    const adminId = getActorId(req, parsed.data.adminId);
    if (!adminId) {
      res.status(400).json({ error: "Validation error" });
      return;
    }

    try {
      await this.lobbyService.deleteLobby(req.params.id, adminId);
      this.realtimePublisher?.lobbyDeleted(req.params.id);
      res.status(204).send();
    } catch (err: any) {
      if (err.message === "Lobby not found") {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err.message.includes("Only host")) {
        res.status(403).json({ error: err.message });
        return;
      }
      throw err;
    }
  }

  async addBot(req: Request, res: Response): Promise<void> {
    const parsed = addBotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation error", details: parsed.error.issues });
      return;
    }

    // Get player name from JWT auth or fall back to provided playerName
    const authName = getAuthenticatedIdentity(req)?.name;
    const playerName = authName || parsed.data.playerName;

    if (!playerName) {
      res.status(400).json({ error: "Validation error" });
      return;
    }

    try {
      const lobby = await this.lobbyService.addBotToLobby(req.params.id, playerName);
      this.realtimePublisher?.lobbyUpdated(lobby);
      res.json(lobby);
    } catch (err: any) {
      if (err.message === "Lobby not found") {
        res.status(404).json({ error: err.message });
        return;
      }
      if (err.message.includes("Only host")) {
        res.status(403).json({ error: err.message });
        return;
      }
      if (err.message.includes("full") || err.message.includes("accepting")) {
        res.status(409).json({ error: err.message });
        return;
      }
      throw err;
    }
  }
}

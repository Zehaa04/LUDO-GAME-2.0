const ACTIVE_GAME_SESSION_KEYS = [
  "game-id",
  "game-status",
  "joined-room",
  "room-code",
  "room-name",
  "ludo-active-lobby",
  "lobby-player-names",
  "lobby-bot-names",
] as const;

type ClearActiveGameSessionOptions = {
  keepFinishedGameId?: boolean;
};

export function clearActiveGameSession(options: ClearActiveGameSessionOptions = {}) {
  ACTIVE_GAME_SESSION_KEYS.forEach((key) => localStorage.removeItem(key));

  if (!options.keepFinishedGameId) {
    localStorage.removeItem("finished-game-id");
  }
}

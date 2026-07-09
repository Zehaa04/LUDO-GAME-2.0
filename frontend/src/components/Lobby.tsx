import "./Lobby.css";
import { useEffect, useRef, useState } from "react";
import {
  clearKeycloakSession,
  hasKeycloakSessionHint,
  logoutFromKeycloak,
} from "../auth/keycloak";
import { getGuestRequestHeaders, isGuestSession } from "../auth/guestIdentity";
import { API_BASE_URL } from "../config";
import {
  joinLobbyRoom,
  leaveLobbyRoom,
  subscribeToLobbyUpdates,
} from "../services/gameSocket";

type LobbyProps = {
  onJoinGame: (gameId: string, level: number, playerCount: number) => void;
  onCreateGame: (players: number) => void;
  onViewLeaderboard?: () => void;
  isDarkMode?: boolean;
};

type LobbyStatus = "waiting" | "running";

type LobbyPlayer = {
  id: string;
  name: string;
  avatar: string;
  isAdmin: boolean;
  isBot?: boolean;
};

type LobbyRoom = {
  id: string;
  hostId: string;
  code: string;
  name: string;
  maxPlayers: number;
  level: number;
  status: LobbyStatus;
  players: LobbyPlayer[];
};

type BackendLobby = {
  id: string;
  code: string;
  hostId: string;
  players: Array<{
    id: string;
    name: string;
    isHost: boolean;
  }>;
  status: "WAITING" | "STARTED" | "CANCELLED";
  gameId?: string;
  level: number;
  maxPlayers?: number;
};

const LOBBIES_KEY = "ludo-lobbies";
const ACTIVE_LOBBY_KEY = "ludo-active-lobby";
const LOBBY_REFRESH_INTERVAL_MS = 3000;

const rooms = [
  {
    code: "CLASS1",
    name: "Classic Room",
    currentPlayers: 2,
    maxPlayers: 4,
    level: 0,
    color: "blue",
  },
];

const levelOptions = [
  {
    value: 0,
    label: "Level 0",
    iconText: "D6",
    difficulty: "Beginner",
    tooltip: "Basic Ludo rules without extra effects.",
    rules: ["Normal dice", "Capturing", "Safe spaces"],
  },
  {
    value: 1,
    label: "Level 1",
    iconText: "EV",
    difficulty: "Easy",
    tooltip: "Basic rules + random events.",
    rules: ["Basic game", "Random events"],
  },
  {
    value: 2,
    label: "Level 2",
    iconText: "NS",
    difficulty: "Medium",
    tooltip: "Random events + no safe spaces.",
    rules: ["Random events", "No safe spaces"],
  },
  {
    value: 3,
    label: "Level 3",
    iconText: "FF",
    difficulty: "Hard",
    tooltip: "Adds friendly fire.",
    rules: ["No safe spaces", "Friendly fire"],
  },
  {
    value: 4,
    label: "Level 4",
    iconText: "RM",
    difficulty: "Expert",
    tooltip: "Hardest mode with restricted movement.",
    rules: ["Friendly fire", "Restricted movement"],
  },
];

const defaultBotNames = ["Turtle", "Owl", "Rabbit"];

function readLobbies(): Record<string, LobbyRoom> {
  try {
    const saved = localStorage.getItem(LOBBIES_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}
function saveLobby(lobby: LobbyRoom) {
  const lobbies = readLobbies();
  lobbies[lobby.code] = lobby;
  localStorage.setItem(LOBBIES_KEY, JSON.stringify(lobbies));
}

function removeSavedLobby(code: string) {
  const lobbies = readLobbies();
  delete lobbies[code];
  localStorage.setItem(LOBBIES_KEY, JSON.stringify(lobbies));
}

function getLobby(code: string) {
  const lobbies = readLobbies();
  return lobbies[code] || null;
}

function getSavedLevel() {
  const savedLevel = Number(localStorage.getItem("ludo-level"));

  if ([0, 1, 2, 3, 4].includes(savedLevel)) {
    return savedLevel;
  }

  return 0;
}

function resetGameSessionState() {
  localStorage.removeItem("game-id");
  localStorage.removeItem("joined-room");
  localStorage.removeItem("game-status");
  localStorage.removeItem("finished-game-id");
  localStorage.removeItem("lobby-bot-names");
}

function mapBackendLobby(
  lobby: BackendLobby,
  name: string,
  maxPlayers: number,
): LobbyRoom {
  return {
    id: lobby.id,
    hostId: lobby.hostId,
    code: lobby.code,
    name,
    maxPlayers,
    level: lobby.level,
    status: lobby.status === "WAITING" ? "waiting" : "running",
    players: lobby.players.map((player) => ({
      id: player.id,
      name: player.name,
      avatar: player.name.startsWith("AI_")
        ? "🤖"
        : player.name.slice(0, 2).toUpperCase(),
      isAdmin: player.isHost,
      isBot: player.name.startsWith("AI_"),
    })),
  };
}

function getPlayerAvatar(player: LobbyPlayer | null): string {
  if (!player) return "＋";
  if (player.isBot) return "🤖";
  return player.avatar || "＋";
}

function getPlayerClass(player: LobbyPlayer | null): string {
  if (!player) return "player-chip empty-slot";
  if (player.isBot) return "player-chip bot-player";
  return "player-chip";
}

function getBotLabel(player: LobbyPlayer | null): string {
  if (!player) return "Empty slot";
  if (player.isBot) return "AI Bot";
  return player.isAdmin ? "Admin" : "Joined";
}

function isBotLobbyPlayer(player: LobbyPlayer): boolean {
  return Boolean(player.isBot) || player.name.startsWith("AI_");
}

function shouldCloseGuestLobbyOnExit(lobby: LobbyRoom, currentUser: string): boolean {
  const currentPlayer = lobby.players.find((player) => player.name === currentUser);
  if (!currentPlayer || isBotLobbyPlayer(currentPlayer)) {
    return false;
  }

  return !lobby.players.some((player) => player.name !== currentUser && !isBotLobbyPlayer(player));
}

function clearSavedActiveLobby(lobby: LobbyRoom) {
  leaveLobbyRoom(lobby.id);
  localStorage.removeItem(ACTIVE_LOBBY_KEY);
  localStorage.removeItem("room-code");
  removeSavedLobby(lobby.code);
}

function requestLobbyLeave(lobby: LobbyRoom, currentUser: string, keepalive = false) {
  const currentPlayer = lobby.players.find((player) => player.name === currentUser);
  if (!currentPlayer) {
    return;
  }

  void fetch(`${API_BASE_URL}/api/lobby/${lobby.id}/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
    credentials: "include",
    keepalive,
    body: JSON.stringify({ playerId: currentPlayer.id, playerName: currentPlayer.name }),
  }).catch(() => undefined);
}

export function Lobby({ onJoinGame, onCreateGame, onViewLeaderboard }: LobbyProps) {
  const user = localStorage.getItem("ludo-user") || "Guest";

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showOfflineLobby, setShowOfflineLobby] = useState(false);
  const [showBotLobby, setShowBotLobby] = useState(false);
  const [showPlayOptions, setShowPlayOptions] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const [roomName, setRoomName] = useState("");
  const [players, setPlayers] = useState(4);
  const [offlinePlayers, setOfflinePlayers] = useState(["Fox", "Turtle", "Owl", "Rabbit"]);
  const [botHumanName, setBotHumanName] = useState(user);
  const [botCount, setBotCount] = useState(3);
  const [selectedLevel, setSelectedLevel] = useState(getSavedLevel);

  const [joinCode, setJoinCode] = useState("");
  const [activeLobby, setActiveLobby] = useState<LobbyRoom | null>(() => {
    const savedCode = localStorage.getItem(ACTIVE_LOBBY_KEY);
    return savedCode ? getLobby(savedCode) : null;
  });
  const restoredActiveLobbyRef = useRef(activeLobby);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    localStorage.setItem("ludo-level", String(selectedLevel));
  }, [selectedLevel]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!activeLobby) return;

    const lobbyId = activeLobby.id;
    const lobbyCode = activeLobby.code;
    let stopped = false;
    let joinedGameId: string | null = null;
    joinLobbyRoom(lobbyId, user);

    const applyLobbyUpdate = (backendLobby: BackendLobby) => {
      if (stopped || backendLobby.id !== lobbyId) return;

      const updatedLobby = mapBackendLobby(
        backendLobby,
        activeLobby.name,
        activeLobby.maxPlayers,
      );
      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);

      const currentPlayer = updatedLobby.players.find((player) => player.name === user);
      if (
        backendLobby.status === "STARTED" &&
        backendLobby.gameId &&
        !currentPlayer?.isAdmin &&
        joinedGameId !== backendLobby.gameId
      ) {
        joinedGameId = backendLobby.gameId;
        localStorage.setItem("joined-room", backendLobby.gameId);
        localStorage.setItem("player-count", String(updatedLobby.players.length));
        localStorage.setItem("lobby-player-names", JSON.stringify(updatedLobby.players.map((player) => player.name)));
        onJoinGame(backendLobby.gameId, updatedLobby.level, updatedLobby.players.length);
      }
    };

    const unsubscribe = subscribeToLobbyUpdates(
      applyLobbyUpdate,
      (deletedLobbyId) => {
        if (stopped || deletedLobbyId !== lobbyId) return;
        localStorage.removeItem(ACTIVE_LOBBY_KEY);
        localStorage.removeItem("room-code");
        setActiveLobby(null);
        setError("The lobby was closed.");
      },
    );

    const refreshLobby = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/lobby/${lobbyCode}`, {
          headers: getGuestRequestHeaders(),
          credentials: "include",
        });

        if (response.status === 404) {
          if (stopped) return;
          stopped = true;
          localStorage.removeItem(ACTIVE_LOBBY_KEY);
          localStorage.removeItem("room-code");
          setActiveLobby(null);
          setError("The lobby was closed.");
          return;
        }

        if (response.ok) {
          applyLobbyUpdate(await response.json());
        }
      } catch {
        return;
      }
    };

    const pollingTimer = window.setInterval(() => void refreshLobby(), LOBBY_REFRESH_INTERVAL_MS);

    return () => {
      stopped = true;
      window.clearInterval(pollingTimer);
      unsubscribe();
    };
  }, [activeLobby?.id, activeLobby?.code, activeLobby?.name, activeLobby?.maxPlayers, user]);

  useEffect(() => {
    return () => {
      if (activeLobby) leaveLobbyRoom(activeLobby.id);
    };
  }, [activeLobby?.id]);

  useEffect(() => {
    const restoredLobby = restoredActiveLobbyRef.current;
    if (!activeLobby || !restoredLobby || restoredLobby.id !== activeLobby.id) {
      return;
    }

    restoredActiveLobbyRef.current = null;
    if (!isGuestSession() || !shouldCloseGuestLobbyOnExit(activeLobby, user)) {
      return;
    }

    requestLobbyLeave(activeLobby, user);
    clearSavedActiveLobby(activeLobby);
    setActiveLobby(null);
  }, [activeLobby?.id, user]);

  useEffect(() => {
    if (!activeLobby || !isGuestSession() || !shouldCloseGuestLobbyOnExit(activeLobby, user)) {
      return;
    }

    const closeGuestLobby = () => {
      requestLobbyLeave(activeLobby, user, true);
      clearSavedActiveLobby(activeLobby);
    };

    window.addEventListener("pagehide", closeGuestLobby);
    return () => window.removeEventListener("pagehide", closeGuestLobby);
  }, [activeLobby, user]);

  const clearMessages = () => {
    setError("");
    setSuccessMessage("");
  };

  const handleCreateLobby = async () => {
    clearMessages();
    resetGameSessionState();

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
        credentials: "include",
        body: JSON.stringify({ hostName: user, level: selectedLevel, maxPlayers: players }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to create lobby");
      }

      const newLobby = mapBackendLobby(
        { ...data, maxPlayers: data.maxPlayers ?? players },
        roomName.trim() || "My Room",
        players,
      );

      saveLobby(newLobby);
      localStorage.setItem(ACTIVE_LOBBY_KEY, newLobby.code);
      localStorage.setItem("room-name", newLobby.name);
      localStorage.setItem("room-code", newLobby.code);
      localStorage.setItem("ludo-level", String(newLobby.level));
      localStorage.setItem("game-mode", "private-room");

      setActiveLobby(newLobby);
      setRoomName("");
      setShowCreateRoom(false);
      setSuccessMessage(`Lobby ${newLobby.code} created.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to create lobby");
    }
  };

  const handleJoinByCode = async () => {
    clearMessages();

    const code = joinCode.trim().toUpperCase();

    if (code.length < 5 || code.length > 6) {
      setError("Invalid Code");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby/${code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
        credentials: "include",
        body: JSON.stringify({ playerName: user }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Invalid Code");
      }

      const updatedLobby = mapBackendLobby(data, `Lobby ${data.code}`, data.maxPlayers ?? 4);
      saveLobby(updatedLobby);
      localStorage.setItem(ACTIVE_LOBBY_KEY, updatedLobby.code);
      localStorage.setItem("room-name", updatedLobby.name);
      localStorage.setItem("room-code", updatedLobby.code);
      localStorage.setItem("ludo-level", String(updatedLobby.level));
      localStorage.setItem("game-mode", "private-room");

      setActiveLobby(updatedLobby);
      setJoinCode("");
      setSuccessMessage(`Joined lobby ${updatedLobby.code}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Invalid Code");
    }

  };

  const handleJoinFocus = () => {
    clearMessages();
    setJoinCode("");
    setTimeout(() => document.getElementById("join-code")?.focus(), 0);
  };

  const handleCopyCode = async () => {
    if (!activeLobby) return;

    try {
      await navigator.clipboard.writeText(activeLobby.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy invite code.");
    }
  };

  const handleAddBot = async () => {
    if (!activeLobby) return;

    clearMessages();

    if (activeLobby.players.length >= activeLobby.maxPlayers) {
      setError("Lobby Full");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/add-bot`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
        credentials: "include",
        body: JSON.stringify({ adminId: activeLobby.hostId }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to add bot");
      }

      const updatedLobby = mapBackendLobby(
        data,
        activeLobby.name,
        activeLobby.maxPlayers,
      );

      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to add bot");
    }
  };

  const handleKickPlayer = async (playerId: string) => {
    if (!activeLobby) return;

    clearMessages();

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/player/${playerId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
        credentials: "include",
        body: JSON.stringify({ adminId: activeLobby.hostId }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to remove player");
      }

      const updatedLobby = mapBackendLobby(
        data,
        activeLobby.name,
        activeLobby.maxPlayers,
      );

      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to remove player");
    }
  };

  const handleLeaveLobby = async () => {
    clearMessages();
    if (!activeLobby) return;

    const currentPlayer = activeLobby.players.find((player) => player.name === user);

    try {
      if (currentPlayer) {
        const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/leave`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
          credentials: "include",
          body: JSON.stringify({ playerId: currentPlayer.id, playerName: currentPlayer.name }),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || "Failed to leave lobby");
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to leave lobby");
      return;
    }

    clearSavedActiveLobby(activeLobby);
    setActiveLobby(null);
  };

  const handleStartGame = async () => {
    if (!activeLobby) return;

    clearMessages();
    resetGameSessionState();

    const currentUser = activeLobby.players.find((player) => player.name === user);

    if (!currentUser?.isAdmin) {
      setError("Only the lobby admin can start the game.");
      return;
    }

    if (activeLobby.players.length < 2) {
      setError("Start Game is enabled at 2+ players.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getGuestRequestHeaders() },
        credentials: "include",
        body: JSON.stringify({ adminId: activeLobby.hostId }),
      });
      const game = await response.json();
      if (!response.ok) {
        throw new Error(game.error || "Failed to start game");
      }

      const updatedLobby: LobbyRoom = { ...activeLobby, status: "running" };
      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);

      localStorage.setItem(ACTIVE_LOBBY_KEY, updatedLobby.code);
      localStorage.setItem("joined-room", game.id);
      localStorage.setItem("room-code", updatedLobby.code);
      localStorage.setItem("room-name", updatedLobby.name);
      localStorage.setItem("player-count", String(updatedLobby.players.length));
      localStorage.setItem("ludo-level", String(updatedLobby.level));
      localStorage.setItem("game-mode", "private-room");
      localStorage.setItem(
        "lobby-player-names",
        JSON.stringify(updatedLobby.players.map((p) => p.name))
      );

      onJoinGame(game.id, updatedLobby.level, updatedLobby.players.length);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to start game");
    }
  };

  const handleJoinStaticRoom = (room: (typeof rooms)[number]) => {
    localStorage.setItem("game-mode", "online");
    localStorage.setItem("room-code", room.code);
    onJoinGame(room.code, room.level, room.currentPlayers);
  };

  const handleLogout = async () => {
    if (hasKeycloakSessionHint()) {
      await logoutFromKeycloak();
      return;
    }

    clearKeycloakSession();
    window.location.assign("/");
  };

  const handleOfflinePlayerChange = (index: number, value: string) => {
    setOfflinePlayers((current) => {
      const next = [...current];
      next[index] = value;
      return next;
    });
  };

  const handleAddOfflinePlayer = () => {
    if (offlinePlayers.length >= 4) return;
    const nextLabel = `Player ${offlinePlayers.length + 1}`;
    setOfflinePlayers((current) => [...current, nextLabel]);
  };

  const handleRemoveOfflinePlayer = (index: number) => {
    setOfflinePlayers((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const renderLevelCards = () => (
    <div className="level-choice-grid" aria-label="Game level">
      {levelOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`level-choice-card level-choice-${option.value} ${
            selectedLevel === option.value ? "active" : ""
          }`}
          onClick={() => setSelectedLevel(option.value)}
        >
          <span className="level-choice-top">
            <span className="level-choice-icon">{option.iconText}</span>
            <span className="level-choice-number">{option.label}</span>
          </span>
          <span className="level-choice-difficulty">{option.difficulty}</span>
          <strong>{option.tooltip}</strong>
          <span className="level-choice-rules">{option.rules.join(" - ")}</span>
        </button>
      ))}
    </div>
  );

  const handleStartOfflineLobby = () => {
    resetGameSessionState();

    const cleanedPlayers = offlinePlayers.filter(Boolean).slice(0, 4);
    if (cleanedPlayers.length < 2) {
      setError("At least 2 players are required for an offline lobby.");
      return;
    }

    localStorage.setItem("player-count", String(cleanedPlayers.length));
    localStorage.setItem("ludo-level", String(selectedLevel));
    localStorage.setItem("lobby-player-names", JSON.stringify(cleanedPlayers));
    localStorage.setItem("game-mode", "offline");
    localStorage.removeItem("room-code");
    localStorage.removeItem("ludo-active-lobby");
    setShowOfflineLobby(false);
    onCreateGame(cleanedPlayers.length);
  };

  const handleStartBotMatch = () => {
    resetGameSessionState();

    const humanName = botHumanName.trim() || user || "Player";
    const botNames = defaultBotNames.slice(0, botCount);

    localStorage.setItem("ludo-user", humanName);
    localStorage.setItem("player-count", String(botNames.length + 1));
    localStorage.setItem("ludo-level", String(selectedLevel));
    localStorage.setItem("lobby-player-names", JSON.stringify([humanName]));
    localStorage.setItem("lobby-bot-names", JSON.stringify(botNames));
    localStorage.setItem("game-mode", "bot-match");
    localStorage.removeItem("room-code");
    localStorage.removeItem("ludo-active-lobby");
    setShowBotLobby(false);
    onCreateGame(botNames.length + 1);
  };

  return (
    <div className="lobby-page">
      {!isOnline && (
        <div className="network-banner">
          Network error — reconnecting...
        </div>
      )}

      <div className="glow glow-blue" />
      <div className="glow glow-purple" />

      <header className="lobby-header">
        <div className="brand-row">
          <div className="ludo-logo">
            <div className="logo-ring" />
            <div className="logo-dice">🎲</div>
          </div>

          <div>
            <p className="eyebrow">Premium Ludo Experience</p>
            <h1>Welcome back, {user}</h1>
            <p className="subtitle">
              Create a lobby, invite friends, join with a code, or start a quick match.
            </p>
          </div>
        </div>

        <div className="header-actions">
          <button
            className="small-btn instruction-btn"
            onClick={() => { window.location.href = "/rules"; }}
          >
            📘 Instructions
          </button>
          <button className="small-btn" onClick={handleLogout}>
            Sign out
          </button>
          <button className="small-btn" onClick={() => { window.location.href = "/settings"; }}>
            Settings
          </button>
          <button className="small-btn" onClick={() => onViewLeaderboard?.()}>
            Leaderboard
          </button>
        </div>
      </header>

      {(error || successMessage) && (
        <div className={error ? "lobby-alert lobby-error" : "lobby-alert lobby-success"}>
          {error || successMessage}
        </div>
      )}

      <main className="lobby-layout">
        <section className="hero-card">
          <div className="hero-text">
            <span className="badge">Online Lobby</span>
            <h2>Start your next match</h2>
            <p>
              Create a private lobby, share the code, and build a match with up to four players.
            </p>

            <div className="join-code-box">
              <label htmlFor="join-code">Join lobby with invite code</label>

              <div className="join-code-row">
                <input
                  id="join-code"
                  value={joinCode}
                  maxLength={6}
                  placeholder="ABC123"
                  onChange={(event) =>
                    setJoinCode(event.target.value.toUpperCase())
                  }
                />

                <button className="primary-btn" onClick={handleJoinByCode}>
                  Join
                </button>
              </div>
            </div>
          </div>

          <div className="preview-card">
            <div className="modern-board">
              <span className="tile tile-red" />
              <span className="tile tile-green" />
              <span className="tile tile-blue" />
              <span className="tile tile-yellow" />
              <div className="board-center">♛</div>
            </div>
          </div>
        </section>

        <section className="panel modes-card">
          <div className="panel-title">
            <h3>Game Modes</h3>
            <span>Lobby Flow</span>
          </div>

          <div className="modes-list">
            <button
              onClick={() => setShowPlayOptions(true)}
              className="mode-item"
            >
              <span className="mode-icon">◆</span>
              <div>
                <strong>Play</strong>
                <p>Create a private lobby or join one with an invite code.</p>
              </div>
            </button>
          </div>

          {activeLobby && (
            <div className="created-lobby-card">
              <div className="created-lobby-header">
                <div>
                  <span className="room-label">Admin Lobby</span>
                  <h4>{activeLobby.name}</h4>
                  <p>
                    {activeLobby.players.length}/{activeLobby.maxPlayers} players joined · Level{" "}
                    {activeLobby.level}
                  </p>
                </div>

                <div className="invite-code-box">
                  <span>Invite Code</span>
                  <strong>{activeLobby.code}</strong>
                  <button className="ghost-btn" onClick={handleCopyCode}>
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="players-list">
                {Array.from({ length: activeLobby.maxPlayers }, (_, index) => {
                  const player = activeLobby.players[index];
                  const isHost = player?.isAdmin;

                  return (
                    <div
                      className={getPlayerClass(player)}
                      key={index}
                    >
                      <span className="player-avatar">
                        {getPlayerAvatar(player)}
                      </span>

                      <div className="player-meta">
                        <strong>{player ? player.name : "Waiting..."}</strong>
                        <p>{getBotLabel(player)}</p>
                      </div>

                      {player && !isHost && (
                        <button
                          className="player-action-btn"
                          onClick={() => handleKickPlayer(player.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="created-lobby-actions">
                <button
                  className="ghost-btn"
                  onClick={handleAddBot}
                  disabled={activeLobby.players.length >= activeLobby.maxPlayers}
                >
                  + Add Bot
                </button>

                <button className="ghost-btn" onClick={handleLeaveLobby}>
                  Leave Lobby
                </button>

                <button
                  className="primary-btn start-game-btn"
                  onClick={handleStartGame}
                  disabled={activeLobby.players.length < 2}
                >
                  Start Game
                </button>
              </div>
            </div>
          )}

        </section>
      </main>

      {showRules && (
        <div className="modal-overlay">
          <div className="rules-modal">
            <h2>📘 Ludo Instructions</h2>

            <p className="rules-intro">
              Move all four pieces from your base to your home area before the
              other players.
            </p>

            <div className="rules-content">
              <section>
                <h3>Basic Rules</h3>
                <ul>
                  <li>Roll a 6 to move a piece out of the base.</li>
                  <li>Move clockwise according to the dice value.</li>
                  <li>Land on an opponent piece to send it back home.</li>
                  <li>Star fields are safe spaces.</li>
                  <li>The first player with all pieces home wins.</li>
                </ul>
              </section>

              <section>
                <h3>Levels</h3>
                <ul>
                  <li>Level 0: Basic game.</li>
                  <li>Level 1: Random events.</li>
                  <li>Level 2: No safe spaces.</li>
                  <li>Level 3: Friendly fire.</li>
                  <li>Level 4: Restricted movement.</li>
                </ul>
              </section>
            </div>

            <button
              className="primary-btn rules-close-btn"
              onClick={() => setShowRules(false)}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {showPlayOptions && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Play</h2>
            <p>Choose how you want to start the next game.</p>

            <div className="play-option-grid">
              <button className="play-option-card" onClick={() => { setShowPlayOptions(false); setShowCreateRoom(true); }}>
                <strong>Create Lobby</strong>
                <span>Generate a code and invite friends.</span>
              </button>
              <button className="play-option-card" onClick={() => { setShowPlayOptions(false); setShowOfflineLobby(true); }}>
                <strong>Local Friends</strong>
                <span>Everyone plays turn by turn on one device.</span>
              </button>
              <button className="play-option-card" onClick={() => { setShowPlayOptions(false); setShowBotLobby(true); }}>
                <strong>Play Bots</strong>
                <span>Start a match against backend AI opponents.</span>
              </button>
            </div>

            <div className="modal-actions">
              <button className="ghost-btn" onClick={() => setShowPlayOptions(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showOfflineLobby && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Local Friends</h2>
            <p>Set up a hot-seat game on one PC. Everyone rolls and moves their own pieces.</p>

            <label>Players</label>
            <div className="offline-player-list">
              {offlinePlayers.map((player, index) => (
                <div className="offline-player-card" key={`offline-player-${index}`}>
                  <div className="offline-player-header">
                    <span className="offline-player-label">{player}</span>
                    <button className="player-action-btn" onClick={() => handleRemoveOfflinePlayer(index)}>
                      ×
                    </button>
                  </div>
                  <input
                    value={player}
                    onChange={(event) => handleOfflinePlayerChange(index, event.target.value)}
                    placeholder={`Player ${index + 1}`}
                  />
                </div>
              ))}
            </div>

            <button className="ghost-btn add-player-btn" onClick={handleAddOfflinePlayer}>
              Add Player
            </button>

            <label>Game Level</label>
            {renderLevelCards()}

            <div className="modal-actions">
              <button className="ghost-btn" onClick={() => setShowOfflineLobby(false)}>
                Cancel
              </button>

              <button className="primary-btn" onClick={handleStartOfflineLobby}>
                Start Local Game
              </button>
            </div>
          </div>
        </div>
      )}

      {showBotLobby && (
        <div className="modal-overlay">
          <div className="create-room-modal wide-modal">
            <h2>Play Bots</h2>
            <p>Play alone against real backend bots. You roll for yourself, the bots play automatically.</p>

            <label>Your Name</label>
            <input
              value={botHumanName}
              onChange={(event) => setBotHumanName(event.target.value)}
              placeholder="Your name"
            />

            <label>Bot Opponents</label>
            <div className="player-options three-options">
              {[1, 2, 3].map((count) => (
                <button
                  key={count}
                  type="button"
                  className={botCount === count ? "active" : ""}
                  onClick={() => setBotCount(count)}
                >
                  {count} Bot{count > 1 ? "s" : ""}
                </button>
              ))}
            </div>

            <div className="bot-preview-list">
              {defaultBotNames.slice(0, botCount).map((botName) => (
                <span key={botName}>{botName}</span>
              ))}
            </div>

            <label>Game Level</label>
            {renderLevelCards()}

            <div className="modal-actions">
              <button className="ghost-btn" onClick={() => setShowBotLobby(false)}>
                Cancel
              </button>

              <button className="primary-btn" onClick={handleStartBotMatch}>
                Start Bot Match
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateRoom && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Create Lobby</h2>
            <p>Choose players, level and generate a private invite code.</p>

            <label>Room Name</label>
            <input
              type="text"
              placeholder="Enter room name"
              value={roomName}
              onChange={(event) => setRoomName(event.target.value)}
            />

            <label>Players</label>
            <div className="player-options three-options">
              {[2, 3, 4].map((count) => (
                <button
                  key={count}
                  className={players === count ? "active" : ""}
                  onClick={() => {
                    setPlayers(count);
                    localStorage.setItem("player-count", String(count));
                  }}
                >
                  {count} Players
                </button>
              ))}
            </div>

            <label>Game Level</label>
            {renderLevelCards()}

            <div className="modal-actions">
              <button
                className="ghost-btn"
                onClick={() => setShowCreateRoom(false)}
              >
                Cancel
              </button>

              <button className="primary-btn" onClick={handleCreateLobby}>
                Create Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

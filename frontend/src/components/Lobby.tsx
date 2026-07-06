import "./Lobby.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  clearKeycloakSession,
  hasKeycloakSessionHint,
  logoutFromKeycloak,
} from "../auth/keycloak";
import { API_BASE_URL } from "../config";
import {
  joinLobbyRoom,
  leaveLobbyRoom,
  subscribeToLobbyUpdates,
} from "../services/gameSocket";

type LobbyProps = {
  onJoinGame: (gameId: string, level: number, playerCount: number) => void;
  onCreateGame: (players: number) => void;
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
};

const LOBBIES_KEY = "ludo-lobbies";
const ACTIVE_LOBBY_KEY = "ludo-active-lobby";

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
    tooltip: "Basic Ludo rules without extra effects.",
  },
  {
    value: 1,
    label: "Level 1",
    tooltip: "Basic rules + random events.",
  },
  {
    value: 2,
    label: "Level 2",
    tooltip: "Random events + no safe spaces.",
  },
  {
    value: 3,
    label: "Level 3",
    tooltip: "Adds friendly fire.",
  },
  {
    value: 4,
    label: "Level 4",
    tooltip: "Hardest mode with restricted movement.",
  },
];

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
        ? "\u{1F916}"
        : player.name.slice(0, 2).toUpperCase(),
      isAdmin: player.isHost,
      isBot: player.name.startsWith("AI_"),
    })),
  };
}

function getPlayerAvatar(player: LobbyPlayer | null): string {
  if (!player) return "+";
  if (player.isBot) return "\u{1F916}";
  return player.avatar || "+";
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

export function Lobby({ onJoinGame, onCreateGame }: LobbyProps) {
  const navigate = useNavigate();
  const user = localStorage.getItem("ludo-user") || "Guest";

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const [roomName, setRoomName] = useState("");
  const [players, setPlayers] = useState(4);
  const [selectedLevel, setSelectedLevel] = useState(getSavedLevel);

  const [joinCode, setJoinCode] = useState("");

  const [botActionLoading, setBotActionLoading] = useState<string | null>(null);
  const [activeLobby, setActiveLobby] = useState<LobbyRoom | null>(() => {
    const savedCode = localStorage.getItem(ACTIVE_LOBBY_KEY);
    return savedCode ? getLobby(savedCode) : null;
  });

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
    joinLobbyRoom(lobbyId, user);

    return subscribeToLobbyUpdates(
      (backendLobby: BackendLobby) => {
        if (backendLobby.id !== lobbyId) return;

        const updatedLobby = mapBackendLobby(
          backendLobby,
          activeLobby.name,
          activeLobby.maxPlayers,
        );
        saveLobby(updatedLobby);
        setActiveLobby(updatedLobby);

        const currentPlayer = updatedLobby.players.find((player) => player.name === user);
        if (backendLobby.status === "STARTED" && backendLobby.gameId && !currentPlayer?.isAdmin) {
          localStorage.setItem("joined-room", backendLobby.gameId);
          localStorage.setItem("player-count", String(updatedLobby.players.length));
          localStorage.setItem("lobby-player-names", JSON.stringify(updatedLobby.players.map((player) => player.name)));
          onJoinGame(backendLobby.gameId, updatedLobby.level, updatedLobby.players.length);
        }
      },
      (deletedLobbyId) => {
        if (deletedLobbyId !== lobbyId) return;
        localStorage.removeItem(ACTIVE_LOBBY_KEY);
        localStorage.removeItem("room-code");
        setActiveLobby(null);
        setError("The lobby was closed.");
      },
    );
  }, [activeLobby?.id]);

  useEffect(() => {
    return () => {
      if (activeLobby) leaveLobbyRoom(activeLobby.id);
    };
  }, [activeLobby?.id]);

  const clearMessages = () => {
    setError("");
    setSuccessMessage("");
  };

  const handleCreateLobby = async () => {
    clearMessages();

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ hostName: user, level: selectedLevel }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || "Failed to create lobby");
      }

      const newLobby = mapBackendLobby(
        data,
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
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to create lobby",
      );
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
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ playerName: user }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || "Invalid Code");
      }

      const updatedLobby = mapBackendLobby(data, `Lobby ${data.code}`, 4);

      if (updatedLobby.status === "running") {
        setError("Game Running");
        return;
      }

      saveLobby(updatedLobby);
      localStorage.setItem(ACTIVE_LOBBY_KEY, updatedLobby.code);
      localStorage.setItem("room-name", updatedLobby.name);
      localStorage.setItem("room-code", updatedLobby.code);
      localStorage.setItem("ludo-level", String(updatedLobby.level));
      localStorage.setItem("game-mode", "private-room");
      localStorage.setItem("joined-room", updatedLobby.code);
      localStorage.setItem("player-count", String(updatedLobby.players.length));

      setActiveLobby(updatedLobby);
      setJoinCode("");
      setSuccessMessage(`Joined lobby ${updatedLobby.code}.`);

      onJoinGame(updatedLobby.code, updatedLobby.level, updatedLobby.players.length);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Invalid Code");
    }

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

    if (activeLobby.status !== "waiting") {
      setError("Bots can only be added while the lobby is waiting.");
      return;
    }

    if (activeLobby.players.length >= activeLobby.maxPlayers) {
      setError("Lobby Full");
      return;
    }

    setBotActionLoading("add");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/lobby/${activeLobby.id}/add-bot`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || "Failed to add bot");
      }

      const updatedLobby = mapBackendLobby(
        data,
        activeLobby.name,
        activeLobby.maxPlayers,
      );

      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);
      setSuccessMessage("Bot added to lobby.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to add bot");
    } finally {
      setBotActionLoading(null);
    }
  };

  const handleRemoveBot = async (player: LobbyPlayer) => {
    if (!activeLobby || !player.isBot) return;

    clearMessages();

    const currentUser = activeLobby.players.find(
      (candidate) => candidate.name === user,
    );

    if (!currentUser?.isAdmin) {
      setError("Only the lobby admin can remove bots.");
      return;
    }

    if (activeLobby.status !== "waiting") {
      setError("Bots can only be removed while the lobby is waiting.");
      return;
    }

    const confirmed = window.confirm(`Remove ${player.name} from the lobby?`);

    if (!confirmed) return;

    setBotActionLoading(player.id);

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/lobby/${activeLobby.id}/player/${player.id}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ adminId: currentUser.id }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message || "Failed to remove bot");
      }

      const updatedLobby = mapBackendLobby(
        data,
        activeLobby.name,
        activeLobby.maxPlayers,
      );

      saveLobby(updatedLobby);
      setActiveLobby(updatedLobby);
      setSuccessMessage("Bot removed from lobby.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to remove bot",
      );
    } finally {
      setBotActionLoading(null);
    }
  };

  const handleLeaveLobby = () => {
    clearMessages();
    if (activeLobby) leaveLobbyRoom(activeLobby.id);
    localStorage.removeItem(ACTIVE_LOBBY_KEY);
    localStorage.removeItem("room-code");
    setActiveLobby(null);
  };

  const handleStartGame = async () => {
    if (!activeLobby) return;

    clearMessages();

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
      const response = await fetch(
        `${API_BASE_URL}/api/lobby/${activeLobby.id}/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ adminId: activeLobby.hostId }),
        },
      );

      const game = await response.json();

      if (!response.ok) {
        throw new Error(game.error || game.message || "Failed to start game");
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
        JSON.stringify(updatedLobby.players.map((player) => player.name)),
      );

      navigate("/game");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to start game",
      );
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

  return (
    <div className="lobby-page">
      {!isOnline && (
        <div className="network-banner">
          Network error - reconnecting...
        </div>
      )}

      <div className="glow glow-blue" />
      <div className="glow glow-purple" />

      <header className="lobby-header">
        <div className="brand-row">
          <div className="ludo-logo">
            <div className="logo-ring" />
            <div className="logo-dice">{"\u{1F3B2}"}</div>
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
            onClick={() => {
              window.location.href = "/rules";
            }}
          >
            {"\u{1F4D8} Instructions"}
          </button>

          <button className="small-btn" onClick={handleLogout}>
            Sign out
          </button>

          <button
            className="small-btn"
            onClick={() => {
              window.location.href = "/settings";
            }}
          >
            Settings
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
              Generate a 6-character invite code, share it with friends and start
              when at least two players have joined.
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
              <div className="board-center">{"\u{1F451}"}</div>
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
              onClick={() => {
                localStorage.setItem("game-mode", "ai");
                onCreateGame(2);
              }}
              className="mode-item"
            >
              <span className="mode-icon">{"\u2726"}</span>
              <div>
                <strong>1 vs AI</strong>
                <p>Play instantly against an AI opponent.</p>
              </div>
            </button>

            <button
              onClick={() => handleJoinStaticRoom(rooms[0])}
              className="mode-item"
            >
              <span className="mode-icon">{"\u{1F310}"}</span>
              <div>
                <strong>Online Match</strong>
                <p>Join a ready online room and start quickly.</p>
              </div>
            </button>

            <button
              onClick={() => setShowCreateRoom(true)}
              className="mode-item"
            >
              <span className="mode-icon">{"\u2795"}</span>
              <div>
                <strong>Create Lobby</strong>
                <p>Create a private lobby with an invite code.</p>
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
                    {activeLobby.players.length}/{activeLobby.maxPlayers} players joined{" "}
                    {"\u00B7"} Level {activeLobby.level}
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
                  const canRemoveBot =
                    Boolean(player?.isBot) &&
                    activeLobby.status === "waiting" &&
                    activeLobby.players.some(
                      (candidate) => candidate.name === user && candidate.isAdmin,
                    );

                  return (
                    <div
                      key={index}
                      className={getPlayerClass(player ?? null)}
                    >
                      <div className="player-slot-content">
                        <span className="player-avatar">
                          {getPlayerAvatar(player ?? null)}
                        </span>

                        <div className="player-copy">
                          <strong>{player ? player.name : "Waiting..."}</strong>
                          <p>{getBotLabel(player ?? null)}</p>
                        </div>
                      </div>

                      {player && canRemoveBot && (
                        <button
                          type="button"
                          className="kick-bot-btn"
                          onClick={() => handleRemoveBot(player)}
                          disabled={botActionLoading === player.id}
                          title="Remove bot from lobby"
                        >
                          {botActionLoading === player.id ? "..." : "\u00D7"}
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
                  disabled={
                    activeLobby.status !== "waiting" ||
                    activeLobby.players.length >= activeLobby.maxPlayers ||
                    botActionLoading === "add"
                  }
                  title={
                    activeLobby.players.length >= activeLobby.maxPlayers
                      ? "Lobby is full"
                      : "Add bot to lobby"
                  }
                >
                  {botActionLoading === "add" ? "Adding..." : "+ Add Bot"}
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

          <div className="available-room">
            <div className="room-header-line">
              <div>
                <h4>Available Room</h4>
                <p>Join an open room and start playing online.</p>
              </div>

              <span className="room-label">1 room</span>
            </div>

            {rooms.map((room) => (
              <div className={"game-item compact-room " + room.color} key={room.code}>
                <div className="room-info">
                  <span className="room-status-dot" />

                  <div>
                    <strong>{room.name}</strong>

                    <p>
                      {room.currentPlayers}/{room.maxPlayers} players online
                    </p>

                    <div className="room-meta">
                      <span className="room-level">Level {room.level}</span>
                      <span className="room-players">Code {room.code}</span>
                    </div>
                  </div>
                </div>

                <button onClick={() => handleJoinStaticRoom(room)}>
                  Join
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>

      {showRules && (
        <div className="modal-overlay">
          <div className="rules-modal">
            <h2>{"\u{1F4D8} Ludo Instructions"}</h2>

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

      {showCreateRoom && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Create Your Lobby</h2>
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
                  onClick={() => setPlayers(count)}
                >
                  {count} Players
                </button>
              ))}
            </div>

            <label>Game Level</label>
            <select
              className="level-selector"
              value={selectedLevel}
              onChange={(event) => setSelectedLevel(Number(event.target.value))}
            >
              {levelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <p className="level-tooltip">
              {levelOptions.find((option) => option.value === selectedLevel)?.tooltip}
            </p>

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



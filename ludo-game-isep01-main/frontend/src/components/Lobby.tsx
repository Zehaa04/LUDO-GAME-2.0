import "./Lobby.css";
import { useEffect, useState } from "react";
import {
  clearKeycloakSession,
  hasKeycloakSessionHint,
  logoutFromKeycloak,
} from "../auth/keycloak";
import { API_BASE_URL } from "../config";

type LobbyProps = {
  onJoinGame: (gameId: string, level: number, playerCount: number) => void;
  onCreateGame: (players: number, botCount: number) => void;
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

function getBotName(index: number): string {
  const names = ["Terminator", "R2D2", "C3PO", "T-800", "Optimus", "Bumblebee", "Megatron", "WALL-E"];
  return `AI_${names[index % names.length]}`;
}

// Helper function to create a player object
function createPlayer(name: string, index: number, isBot: boolean): LobbyPlayer {
  return {
    id: `player-${index}`,
    name: name,
    avatar: isBot ? "🤖" : name.slice(0, 2).toUpperCase(),
    isAdmin: index === 0,
    isBot: isBot,
  };
}

export function Lobby({ onJoinGame, onCreateGame }: LobbyProps) {
  const user = localStorage.getItem("ludo-user") || "Guest";

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const [roomName, setRoomName] = useState("");
  const [players, setPlayers] = useState(4);
  const [botCount, setBotCount] = useState(0);
  const [selectedLevel, setSelectedLevel] = useState(getSavedLevel);

  const [joinCode, setJoinCode] = useState("");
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

  const clearMessages = () => {
    setError("");
    setSuccessMessage("");
  };

  const maxBots = Math.max(0, players - 1);

  const handleCreateLobby = async () => {
    clearMessages();

    if (players - botCount < 1) {
      setError("At least 1 human player required");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          hostName: user,
          level: selectedLevel,
          maxPlayers: players,
          numOfAiPlayers: botCount,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to create lobby");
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
      localStorage.setItem("bot-count", String(botCount));

      setActiveLobby(newLobby);
      setRoomName("");
      setShowCreateRoom(false);
      setSuccessMessage(`Lobby ${newLobby.code} created with ${botCount} bot${botCount > 1 ? 's' : ''}.`);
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

    // First, get the lobby details
    let lobby: LobbyRoom | null = null;
    try {
      const response = await fetch(`${API_BASE_URL}/api/lobby/${code}`, {
        method: "GET",
        credentials: "include",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Lobby not found");
      }
      lobby = mapBackendLobby(data, `Lobby ${data.code}`, 4);
    } catch (error) {
      setError("Lobby not found or invalid code");
      return;
    }

    if (!lobby) {
      setError("Lobby not found");
      return;
    }

    if (lobby.status === "running") {
      setError("Game Running");
      return;
    }

    if (lobby.players.length >= lobby.maxPlayers) {
      setError("Lobby Full");
      return;
    }

    const alreadyJoined = lobby.players.some((player) => player.name === user);

    const updatedLobby: LobbyRoom = alreadyJoined
      ? lobby
      : {
          ...lobby,
          players: [
            ...lobby.players,
            createPlayer(user, lobby.players.length, false),
          ],
        };

    saveLobby(updatedLobby);
    localStorage.setItem(ACTIVE_LOBBY_KEY, updatedLobby.code);
    localStorage.setItem("room-name", updatedLobby.name);
    localStorage.setItem("room-code", updatedLobby.code);
    localStorage.setItem("ludo-level", String(updatedLobby.level));
    localStorage.setItem("game-mode", "private-room");

    setActiveLobby(updatedLobby);
    setJoinCode("");
    setSuccessMessage(`Joined lobby ${updatedLobby.code}.`);

    localStorage.setItem("joined-room", updatedLobby.code);
    localStorage.setItem("player-count", String(updatedLobby.players.length));

    onJoinGame(updatedLobby.code, updatedLobby.level, updatedLobby.players.length);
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
      const botCount = activeLobby.players.filter(p => p.isBot).length;
      const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/add-bot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          adminId: activeLobby.hostId,
          botName: getBotName(botCount)
        }),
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
      setSuccessMessage(`🤖 ${getBotName(botCount)} joined the lobby`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to add bot");
    }
  };

  const handleLeaveLobby = () => {
    clearMessages();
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
      const response = await fetch(`${API_BASE_URL}/api/lobby/${activeLobby.id}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      localStorage.setItem("joined-room", updatedLobby.code);
      localStorage.setItem("room-code", updatedLobby.code);
      localStorage.setItem("room-name", updatedLobby.name);
      localStorage.setItem("player-count", String(updatedLobby.players.length));
      localStorage.setItem("ludo-level", String(updatedLobby.level));
      localStorage.setItem("game-mode", "private-room");
      localStorage.setItem(
        "lobby-player-names",
        JSON.stringify(updatedLobby.players.map((p) => p.name))
      );
      localStorage.setItem(
        "lobby-bot-names",
        JSON.stringify(updatedLobby.players.filter(p => p.isBot).map((p) => p.name))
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

  const handleBotCountChange = (newBotCount: number) => {
    if (players - newBotCount < 1) {
      setError("At least 1 human player required");
      return;
    }
    setBotCount(newBotCount);
    setError("");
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
              onClick={() => {
                localStorage.setItem("game-mode", "ai");
                onCreateGame(2, 1);
              }}
              className="mode-item"
            >
              <span className="mode-icon">✦</span>
              <div>
                <strong>1 vs AI</strong>
                <p>Play instantly against one AI opponent.</p>
              </div>
            </button>

            <button
              onClick={() => {
                localStorage.setItem("game-mode", "ai");
                onCreateGame(3, 2);
              }}
              className="mode-item"
            >
              <span className="mode-icon">✦✦</span>
              <div>
                <strong>1 vs 2 AI</strong>
                <p>Play against two AI opponents.</p>
              </div>
            </button>

            <button
              onClick={() => {
                localStorage.setItem("game-mode", "ai");
                onCreateGame(4, 3);
              }}
              className="mode-item"
            >
              <span className="mode-icon">✦✦✦</span>
              <div>
                <strong>1 vs 3 AI</strong>
                <p>Play against three AI opponents.</p>
              </div>
            </button>

            <button
              onClick={() => handleJoinStaticRoom(rooms[0])}
              className="mode-item"
            >
              <span className="mode-icon">◉</span>
              <div>
                <strong>Online Match</strong>
                <p>Join a ready online room and start quickly.</p>
              </div>
            </button>

            <button
              onClick={() => setShowCreateRoom(true)}
              className="mode-item"
            >
              <span className="mode-icon">◆</span>
              <div>
                <strong>Create Lobby</strong>
                <p>Create a private lobby with custom bot settings.</p>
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
                    {activeLobby.players.some(p => p.isBot) && (
                      <span style={{ marginLeft: '12px', color: '#fbbf24' }}>
                        🤖 {activeLobby.players.filter(p => p.isBot).length} bot(s)
                      </span>
                    )}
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

                  return (
                    <div
                      className={getPlayerClass(player)}
                      key={index}
                    >
                      <span className="player-avatar">
                        {getPlayerAvatar(player)}
                      </span>

                      <div>
                        <strong>{player ? player.name : "Waiting..."}</strong>
                        <p>{getBotLabel(player)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="created-lobby-actions">
                {activeLobby.players.find(p => p.name === user)?.isAdmin && (
                  <button
                    className="ghost-btn"
                    onClick={handleAddBot}
                    disabled={activeLobby.players.length >= activeLobby.maxPlayers}
                  >
                    + Add Bot
                  </button>
                )}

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

      {showCreateRoom && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Create Your Lobby</h2>
            <p>Choose players, bots, level and generate a private invite code.</p>

            <label>Room Name</label>
            <input
              type="text"
              placeholder="Enter room name"
              value={roomName}
              onChange={(event) => setRoomName(event.target.value)}
            />

            <label>Total Players</label>
            <div className="player-options three-options">
              {[2, 3, 4].map((count) => (
                <button
                  key={count}
                  className={players === count ? "active" : ""}
                  onClick={() => {
                    setPlayers(count);
                    if (botCount > count - 1) {
                      setBotCount(count - 1);
                    }
                  }}
                >
                  {count} Players
                </button>
              ))}
            </div>

            <label style={{ marginTop: '16px' }}>
              AI Bots: {botCount}
              <span style={{ marginLeft: '8px', fontSize: '13px', color: '#94a3b8' }}>
                (max {maxBots})
              </span>
            </label>
            <input
              type="range"
              min="0"
              max={maxBots}
              value={botCount}
              onChange={(e) => handleBotCountChange(Number(e.target.value))}
              style={{
                width: '100%',
                marginTop: '8px',
                accentColor: '#3b82f6',
                cursor: 'pointer'
              }}
            />
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '12px',
              color: '#94a3b8',
              marginTop: '4px'
            }}>
              <span>0 Bots</span>
              <span>{maxBots} Bots</span>
            </div>

            <div style={{
              marginTop: '12px',
              padding: '10px 14px',
              borderRadius: '12px',
              background: 'rgba(255,255,255,0.06)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '14px'
            }}>
              <span>👤 Humans: <strong>{players - botCount}</strong></span>
              <span>🤖 Bots: <strong>{botCount}</strong></span>
              <span>🎯 Total: <strong>{players}</strong></span>
            </div>

            <label style={{ marginTop: '16px' }}>Game Level</label>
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

            {selectedLevel > 0 && (
              <div style={{
                marginTop: '12px',
                padding: '12px 16px',
                borderRadius: '12px',
                background: 'rgba(251, 191, 36, 0.15)',
                border: '1px solid rgba(251, 191, 36, 0.3)',
                color: '#fbbf24',
                fontSize: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                <span>⚠️</span>
                <span>Higher levels add complexity that may affect accessibility. Level 0 is recommended for the best experience.</span>
              </div>
            )}

            <div className="modal-actions">
              <button
                className="ghost-btn"
                onClick={() => setShowCreateRoom(false)}
              >
                Cancel
              </button>

              <button className="primary-btn" onClick={handleCreateLobby}>
                Create Lobby {botCount > 0 ? `with ${botCount} Bot${botCount > 1 ? 's' : ''}` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
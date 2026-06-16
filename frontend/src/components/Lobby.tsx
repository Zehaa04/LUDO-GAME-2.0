import "./Lobby.css";
import { useState } from "react";

type LobbyProps = {
  onJoinGame: (gameId: string, level: number, playerCount: number) => void;
  onCreateGame: (players: number) => void;
  isDarkMode?: boolean;
};

const rooms = [
  {
    id: "room-1",
    name: "Classic Room",
    currentPlayers: 2,
    maxPlayers: 4,
    level: 0,
    color: "blue",
    dot: "\u{1F535}",
  },
  {
    id: "room-2",
    name: "Fast Match",
    currentPlayers: 1,
    maxPlayers: 2,
    level: 2,
    color: "green",
    dot: "\u{1F7E2}",
  },
  {
    id: "room-3",
    name: "Friends Lobby",
    currentPlayers: 3,
    maxPlayers: 4,
    level: 4,
    color: "yellow",
    dot: "\u{1F7E1}",
  },
];

export function Lobby({ onJoinGame, onCreateGame }: LobbyProps) {
  const user = localStorage.getItem("ludo-user") || "Guest";

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [players, setPlayers] = useState(4);

  return (
    <div className="lobby-page">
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
              Choose your mode, create a room, or join active players.
            </p>
          </div>
        </div>
      </header>

      <main className="lobby-layout">
        {/* HERO */}
        <section className="hero-card">
          <div className="hero-text">
            <span className="badge">Online Lobby</span>
            <h2>Start your next match</h2>
            <p>
              Premium Ludo experience with AI battles, online matches and
              private rooms.
            </p>
          </div>

          <div className="preview-card">
            <div className="modern-board">
              <span className="tile tile-red" />
              <span className="tile tile-green" />
              <span className="tile tile-blue" />
              <span className="tile tile-yellow" />

              <div className="board-center">{"\u265B"}</div>
            </div>
          </div>
        </section>

        {/* GAME MODES */}
        <section className="panel modes-card">
          <div className="panel-title">
            <h3>Game Modes</h3>
            <span>3 options</span>
          </div>

          <button
            onClick={() => {
              localStorage.setItem("game-mode", "ai");
              onCreateGame(2);
            }}
            className="mode-item"
          >
            <span className="mode-icon">{"\u2726"}</span>
            <div>
              <strong>1 vs KI</strong>
              <p>Play instantly against intelligent AI.</p>
            </div>
          </button>

          <button
            onClick={() => {
              localStorage.setItem("game-mode", "online");
              onJoinGame("online-match", 0, 4);
            }}
            className="mode-item"
          >
            <span className="mode-icon">{"\u25C9"}</span>
            <div>
              <strong>Online Match</strong>
              <p>Play against real players online.</p>
            </div>
          </button>

          <button
            onClick={() => setShowCreateRoom(true)}
            className="mode-item"
          >
            <span className="mode-icon">{"\u25C6"}</span>
            <div>
              <strong>Create Room</strong>
              <p>Create your private room and invite friends.</p>
            </div>
          </button>
        </section>

        {/* ACTIVE GAMES */}
        <section className="panel games-card">
          <div className="panel-title">
            <h3>Active Games</h3>
            <span>{rooms.length} rooms</span>
          </div>

          {rooms.map((room) => (
            <div className={`game-item ${room.color}`} key={room.id}>
              <div>
                <strong>
                  {room.dot} {room.name}
                </strong>

                <p>
                  {room.currentPlayers}/{room.maxPlayers} players online
                </p>

                <span className="room-level">Level {room.level}</span>
              </div>

              <button
                onClick={() => {
                  localStorage.setItem("game-mode", "online");
                  onJoinGame(room.id, room.level, room.maxPlayers);
                }}
              >
                Join
              </button>
            </div>
          ))}
        </section>
      </main>

      {/* CREATE ROOM MODAL */}
      {showCreateRoom && (
        <div className="modal-overlay">
          <div className="create-room-modal">
            <h2>Create Your Room</h2>
            <p>Customize your Ludo match and invite players.</p>

            <label>Room Name</label>
            <input
              type="text"
              placeholder="Enter room name"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />

            <label>Players</label>
            <div className="player-options three-options">
              <button
                className={players === 2 ? "active" : ""}
                onClick={() => setPlayers(2)}
              >
                2 Players
              </button>

              <button
                className={players === 3 ? "active" : ""}
                onClick={() => setPlayers(3)}
              >
                3 Players
              </button>

              <button
                className={players === 4 ? "active" : ""}
                onClick={() => setPlayers(4)}
              >
                4 Players
              </button>
            </div>

            <div className="modal-actions">
              <button
                className="ghost-btn"
                onClick={() => setShowCreateRoom(false)}
              >
                Cancel
              </button>

              <button
                className="primary-btn"
                onClick={() => {
                  localStorage.setItem("game-mode", "private-room");
                  localStorage.setItem("room-name", roomName || "My Room");
                  onCreateGame(players);
                  setShowCreateRoom(false);
                }}
              >
                Create Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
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
  },
];

export function Lobby({ onJoinGame, onCreateGame }: LobbyProps) {
  const user = localStorage.getItem("ludo-user") || "Guest";

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showRules, setShowRules] = useState(false);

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

        <div className="header-actions">
          <button
            className="small-btn instruction-btn"
            onClick={() => setShowRules(true)}
          >
            📘 Instructions
          </button>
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
        {/* GAME MODES + ROOM */}
        <section className="panel modes-card">
          <div className="panel-title">
            <h3>Game Modes</h3>
            <span>3 modes + 1 room</span>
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
          </div>

          <div className="available-room">
            <div className="room-header-line">
              <div>
                <h4>Available Room</h4>
                <p>Join an open room and start playing online.</p>
              </div>

              <span className="room-label">1 room</span>
            </div>

            {rooms.map((room) => (
              <div className={"game-item compact-room " + room.color} key={room.id}>
                <div className="room-info">
                  <span className="room-status-dot" />

                  <div>
                    <strong>{room.name}</strong>

                    <p>
                      {room.currentPlayers}/{room.maxPlayers} players online
                    </p>

                    <div className="room-meta">
                      <span className="room-level">Level {room.level}</span>
                      <span className="room-players">Open match</span>
                    </div>
                  </div>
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
          </div>
        </section>
        </main>

      {/* RULES MODAL */}
      {showRules && (
        <div className="modal-overlay">
          <div className="rules-modal">
            <h2>📘 Ludo Instructions</h2>

            <p className="rules-intro">
              The goal of the game is to be the first player to move all four
              pieces from the starting area, across the board, into your own
              home column and finally into the destination box.
            </p>

            <div className="rules-content">
              <section>
                <h3>1. Board Terms</h3>
                <ul>
                  <li>
                    <strong>Field B:</strong> Starting area. All four pieces
                    start there.
                  </li>
                  <li>
                    <strong>Field A:</strong> Entry field onto the board.
                  </li>
                  <li>
                    <strong>Home Column:</strong> Your own final path before
                    reaching home.
                  </li>
                  <li>
                    <strong>Destination Box / Home:</strong> The final target
                    area.
                  </li>
                  <li>
                    <strong>Safe Spaces:</strong> Protected spaces where pieces
                    cannot normally be captured.
                  </li>
                </ul>
              </section>

              <section>
                <h3>2. Game Setup</h3>
                <ul>
                  <li>
                    Each player chooses a character: Hare, Fox, Turtle or Owl.
                  </li>
                  <li>
                    At the start, all four pieces are placed on the colored B
                    fields.
                  </li>
                  <li>The youngest player goes first.</li>
                  <li>Play continues clockwise.</li>
                </ul>
              </section>

              <section>
                <h3>3. Basic Gameplay</h3>
                <ul>
                  <li>
                    On your turn, roll the dice and move one of your pieces
                    forward by the number rolled.
                  </li>
                  <li>
                    If you have multiple pieces on the board, you can choose
                    which one to move.
                  </li>
                  <li>
                    Pieces on the B fields can only enter the board by rolling
                    a 6.
                  </li>
                  <li>
                    A piece enters the board by moving from the B field to its
                    own A field.
                  </li>
                  <li>No more than two pieces can stand on the same tile.</li>
                  <li>
                    When two pieces of the same player occupy one tile, they
                    create a barrier.
                  </li>
                  <li>Other pieces cannot move through or pass a barrier.</li>
                </ul>
              </section>

              <section>
                <h3>4. Capturing</h3>
                <ul>
                  <li>
                    If you land exactly on a tile occupied by an opponent&apos;s
                    piece, you capture it.
                  </li>
                  <li>The captured piece is sent back to its B field.</li>
                  <li>
                    You must land exactly on the opponent&apos;s tile to capture
                    it.
                  </li>
                  <li>You cannot normally capture your own pieces.</li>
                  <li>After capturing a piece, you can roll again.</li>
                </ul>
              </section>

              <section>
                <h3>5. Special Rule: Rolling a 6</h3>
                <ul>
                  <li>Rolling a 6 gives you an extra turn.</li>
                  <li>
                    If you still have pieces on your B fields, you must bring a
                    new piece onto the board.
                  </li>
                  <li>
                    If your A field is occupied by two of your own pieces, you
                    must move one of them forward first.
                  </li>
                  <li>
                    If two opponent pieces are on your A field, you capture one
                    of them when entering from your B field.
                  </li>
                  <li>
                    Rolling three 6s in a row sends the moved piece back to
                    field B.
                  </li>
                  <li>
                    If you bring your last piece home with a 6, you do not get
                    an extra roll.
                  </li>
                  <li>
                    To enter the destination box, you must roll the exact
                    remaining number of steps.
                  </li>
                </ul>
              </section>

              <section>
                <h3>6. Home Column</h3>
                <ul>
                  <li>
                    After completing a full lap around the board, your piece
                    enters your own home column.
                  </li>
                  <li>Opponent home columns cannot be entered.</li>
                  <li>
                    Pieces cannot normally be captured inside the home column.
                  </li>
                  <li>Pieces can pass each other inside the home column.</li>
                  <li>
                    If Friendly Fire and No Safe Spaces are both enabled,
                    players can capture their own pieces.
                  </li>
                </ul>
              </section>

              <section>
                <h3>7. Game End</h3>
                <ul>
                  <li>
                    The first player or team to bring all pieces into the
                    destination box wins.
                  </li>
                  <li>
                    Other players can continue playing for the remaining
                    places.
                  </li>
                </ul>
              </section>

              <section>
                <h3>8. AI Bots</h3>
                <ul>
                  <li>You can play against AI bots.</li>
                  <li>Available difficulties: Easy, Medium and Hard.</li>
                </ul>
              </section>

              <section>
                <h3>9. Score and XP</h3>
                <ul>
                  <li>
                    <strong>Bringing a piece home:</strong> 30 points, +20 for
                    each enabled new rule.
                  </li>
                  <li>
                    <strong>Capturing an opponent:</strong> 50 points, +30 for
                    each enabled new rule.
                  </li>
                  <li>
                    <strong>Winning a game:</strong> 100 points, +50 for each
                    enabled new rule.
                  </li>
                  <li>
                    <strong>Payback:</strong> Capture a piece from an opponent
                    who captured your piece before. 30 XP, +20 for each enabled
                    new rule.
                  </li>
                  <li>
                    <strong>Fastest Runners of All:</strong> Bring all your
                    pieces home before anybody else has a single piece home.
                    100 XP, x2.
                  </li>
                  <li>
                    <strong>Risk-Taker:</strong> An enemy lands exactly one tile
                    behind you. 100 XP, +100 for each enabled new rule.
                  </li>
                  <li>
                    <strong>Pacifist:</strong> Finish the game without
                    capturing any piece. 100 XP, x2.
                  </li>
                  <li>
                    <strong>Aggressive:</strong> Capture at least one piece from
                    every player. 100 XP, +50 for each enabled new rule.
                  </li>
                </ul>
              </section>

              <section>
                <h3>10. New Rules</h3>
                <ul>
                  <li>
                    <strong>No Safe Spaces:</strong> There are no shield tiles
                    on the board.
                  </li>
                  <li>
                    <strong>Friendly Fire:</strong> You can capture your own
                    pieces.
                  </li>
                  <li>
                    <strong>Restricted Movement:</strong> You can only move
                    pieces you have not moved before. This resets when a new
                    piece enters or leaves the board, or when all pieces have
                    been used.
                  </li>
                  <li>
                    <strong>Random Events:</strong> Random events can give
                    advantages or disadvantages.
                  </li>
                </ul>
              </section>

              <section>
                <h3>11. Random Events</h3>
                <ul>
                  <li>
                    <strong>Earthquake:</strong> All pieces move forward or
                    backward between 1 and 3 spaces.
                  </li>
                  <li>
                    <strong>Fire:</strong> Each player has a random piece on
                    fire. To save it, the player must roll a specific number.
                    Otherwise, it returns home.
                  </li>
                  <li>
                    <strong>Shield:</strong> A random piece of each player is
                    safe for one turn.
                  </li>
                  <li>
                    <strong>Lightning:</strong> Roll again.
                  </li>
                  <li>
                    <strong>Lucky Day:</strong> Your next roll is doubled.
                  </li>
                </ul>
              </section>

              <section>
                <h3>12. Level Divisions</h3>
                <ul>
                  <li>
                    <strong>Level 0:</strong> Basic Game
                  </li>
                  <li>
                    <strong>Level 1:</strong> Level 0 + Random Events
                  </li>
                  <li>
                    <strong>Level 2:</strong> Level 1 + No Safe Spaces
                  </li>
                  <li>
                    <strong>Level 3:</strong> Level 2 + Friendly Fire
                  </li>
                  <li>
                    <strong>Level 4:</strong> Level 3 + Restricted Movement
                  </li>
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

                  setRoomName("");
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

import { useEffect, useState } from "react";
import { API_BASE_URL } from "../config";

type Game = {
  id: string;
  status: string;
  level?: string;
};

function LobbyPage() {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const fetchGames = async () => {
    try {
      setLoading(true);

      const res = await fetch(`${API_BASE_URL}/api/games`);

      if (!res.ok) {
        throw new Error("Games could not be loaded");
      }

      const data = await res.json();

      if (Array.isArray(data)) {
        setGames(data);
      } else {
        setGames([]);
      }
    } catch (err) {
      console.error("Loading error:", err);
      alert("Game Discovery API is not reachable");
    } finally {
      setLoading(false);
    }
  };

  const createGame = async () => {
    try {
      setCreating(true);

      const res = await fetch(`${API_BASE_URL}/api/games`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        throw new Error("Game could not be created");
      }

      await fetchGames();
    } catch (err) {
      console.error("Creation error:", err);
      alert("New game could not be created");
    } finally {
      setCreating(false);
    }
  };

  const joinGame = (gameId: string) => {
    alert(`Joining Game: ${gameId}`);
    // Later:
    // navigate(`/game/${gameId}`);
  };

  useEffect(() => {
    fetchGames();
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)",
        color: "#F8FAFC",
        padding: "40px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "40px",
          flexWrap: "wrap",
          gap: "20px",
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: "36px",
              fontWeight: 700,
            }}
          >
            Game Lobby
          </h1>

          <p
            style={{
              marginTop: "8px",
              color: "#94A3B8",
              fontSize: "15px",
            }}
          >
            Join an existing game or create your own Ludo room.
          </p>
        </div>

        <button
          onClick={createGame}
          disabled={creating}
          style={{
            padding: "14px 24px",
            background: creating ? "#64748B" : "#3B82F6",
            border: "none",
            borderRadius: "14px",
            color: "white",
            fontSize: "15px",
            fontWeight: 600,
            cursor: creating ? "not-allowed" : "pointer",
            boxShadow: "0 10px 25px rgba(59,130,246,0.35)",
          }}
        >
          {creating ? "Creating..." : "➕ Create New Game"}
        </button>
      </div>

      {/* Game List */}
      <div
        style={{
          background: "rgba(255,255,255,0.08)",
          backdropFilter: "blur(14px)",
          borderRadius: "24px",
          padding: "28px",
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
        }}
      >
        <h2
          style={{
            marginTop: 0,
            marginBottom: "20px",
            fontSize: "24px",
          }}
        >
          Active Games
        </h2>

        {loading ? (
          <div
            style={{
              padding: "30px",
              textAlign: "center",
              color: "#93C5FD",
              fontSize: "18px",
            }}
          >
            Loading games...
          </div>
        ) : games.length === 0 ? (
          <div
            style={{
              padding: "30px",
              textAlign: "center",
              color: "#94A3B8",
              fontSize: "16px",
            }}
          >
            No active games yet. Create the first one
          </div>
        ) : (
          <div style={{ display: "grid", gap: "16px" }}>
            {games.map((game, index) => (
              <div
                key={game.id || index}
                style={{
                  background: "rgba(15,23,42,0.75)",
                  border: "1px solid #334155",
                  borderRadius: "18px",
                  padding: "20px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "16px",
                }}
              >
                <div>
                  <p style={{ margin: "0 0 8px 0", fontWeight: 700 }}>
                    Game ID: {game.id}
                  </p>

                  <p style={{ margin: "0 0 6px 0", color: "#CBD5E1" }}>
                    Status: {game.status || "Waiting for players"}
                  </p>

                  <p style={{ margin: 0, color: "#94A3B8" }}>
                    Level: {game.level || "Classic"}
                  </p>
                </div>

                <button
                  onClick={() => joinGame(game.id)}
                  style={{
                    padding: "12px 20px",
                    background: "#22C55E",
                    border: "none",
                    borderRadius: "12px",
                    color: "white",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Join Game
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default LobbyPage;

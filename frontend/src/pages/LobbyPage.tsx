import { useEffect, useState } from "react";

function LobbyPage() {
  const [games, setGames] = useState<any[]>([]);

  const fetchGames = async () => {
    try {
      const res = await fetch("http://localhost:3000/api/games");
      const data = await res.json();
      setGames(data);
    } catch (err) {
      console.error(err);
    }
  };

  const createGame = async () => {
    try {
      await fetch("http://localhost:3000/api/games", {
        method: "POST",
      });
      fetchGames();
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchGames();
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0f172a",
        color: "white",
        padding: "40px",
      }}
    >
      <h1>🎮 Lobby</h1>

      <button
        onClick={createGame}
        style={{
          marginTop: "20px",
          padding: "10px 20px",
          background: "#3B82F6",
          border: "none",
          borderRadius: "8px",
          color: "white",
          cursor: "pointer",
        }}
      >
        ➕ Create Game
      </button>

      <div style={{ marginTop: "30px" }}>
        <h2>Active Games:</h2>

        {games.length === 0 ? (
          <p>No games yet</p>
        ) : (
          games.map((game, index) => (
            <div
              key={index}
              style={{
                background: "#1e293b",
                padding: "15px",
                borderRadius: "10px",
                marginTop: "10px",
              }}
            >
              <p>ID: {game.id}</p>
              <p>Status: {game.status}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default LobbyPage;
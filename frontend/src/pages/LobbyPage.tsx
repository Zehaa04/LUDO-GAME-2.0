import { useNavigate } from "react-router-dom";
import { Lobby } from "../components/Lobby";
import { getLevelSettings } from "../game/ludoRules";

function LobbyPage() {
  const navigate = useNavigate();

  return (
    <Lobby
      onJoinGame={(gameId, level, playerCount) => {
        localStorage.setItem("joined-room", gameId);
        localStorage.setItem("player-count", String(playerCount));
        localStorage.setItem("ludo-level", String(level));
        localStorage.setItem(
          "ludo-settings",
          JSON.stringify(getLevelSettings(level))
        );

        navigate(`/game?gameId=${encodeURIComponent(gameId)}`);
      }}
      onCreateGame={(players) => {
        localStorage.removeItem("joined-room");
        localStorage.setItem("player-count", String(players));

        const gameMode = localStorage.getItem("game-mode");
        if (gameMode === "offline" || gameMode === "bot-match") {
          const level = Number(localStorage.getItem("ludo-level") || "0");
          localStorage.setItem(
            "ludo-settings",
            JSON.stringify(getLevelSettings(level))
          );
          navigate("/game");
          return;
        }

        navigate("/levels");
      }}
      onViewLeaderboard={() => navigate("/leaderboard")}
      isDarkMode={true}
    />
  );
}

export default LobbyPage;

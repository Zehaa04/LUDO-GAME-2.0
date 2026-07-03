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
      onCreateGame={(players, botCount) => {
        localStorage.removeItem("joined-room");
        localStorage.setItem("player-count", String(players));
        localStorage.setItem("bot-count", String(botCount));
        
        // GameFormat basierend auf Spieler- und Bot-Anzahl
        const totalPlayers = players;
        const humanPlayers = players - botCount;
        
        if (totalPlayers === 2 && botCount === 1) {
          localStorage.setItem("game-format", "1vAI");
        } else if (totalPlayers === 2) {
          localStorage.setItem("game-format", "1v1");
        } else if (botCount > 0 && humanPlayers === 1) {
          localStorage.setItem("game-format", "1vAI_team");
        } else if (botCount > 0 && humanPlayers > 1) {
          localStorage.setItem("game-format", "teamvAI_team");
        } else {
          localStorage.setItem("game-format", "individual");
        }

        navigate("/levels");
      }}
      isDarkMode={true}
    />
  );
}

export default LobbyPage;
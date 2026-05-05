import { useNavigate } from "react-router-dom";
import { Lobby } from "../components/Lobby";
import LudoBoard from "../components/LudoBoard";

function LobbyPage() {
  const navigate = useNavigate();

  return (
    <Lobby
      onJoinGame={(gameId) => {
        localStorage.setItem("joined-room", gameId);
        navigate("/game");
      }}
      onCreateGame={(level) => {
        localStorage.setItem("game-level", String(level));
        navigate("/game");
      }}
      isDarkMode={true}
    />
  );
}

export default LobbyPage;
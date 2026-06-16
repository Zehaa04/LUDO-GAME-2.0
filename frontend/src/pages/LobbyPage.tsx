import { useNavigate } from "react-router-dom";
import { Lobby } from "../components/Lobby";

function LobbyPage() {
  const navigate = useNavigate();

  return (
    <Lobby
      onJoinGame={(gameId) => {
        localStorage.setItem("joined-room", gameId);
        navigate("/game");
      }}
      onCreateGame={(players) => {
        localStorage.setItem("player-count", String(players));
        navigate("/game");
      }}
      isDarkMode={true}
    />
  );
}

export default LobbyPage;

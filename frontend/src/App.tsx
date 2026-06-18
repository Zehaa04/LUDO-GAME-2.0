import { BrowserRouter, Routes, Route } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import LobbyPage from "./pages/LobbyPage";
import LevelsPage from "./pages/LevelsPage";
import RulesPage from "./pages/RulesPage";
import LudoBoard from "./components/LudoBoard";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Login Startseite */}
        <Route path="/" element={<LoginPage />} />

        {/* Lobby */}
        <Route path="/lobby" element={<LobbyPage />} />

        {/* Rules */}
        <Route path="/rules" element={<RulesPage />} />

        {/* Level Auswahl */}
        <Route path="/levels" element={<LevelsPage />} />

        {/* Spielfeld / Game Board */}
        <Route path="/game" element={<LudoBoard />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

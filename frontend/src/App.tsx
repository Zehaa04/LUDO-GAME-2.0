import { BrowserRouter, Routes, Route } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import LobbyPage from "./pages/LobbyPage";
import LudoBoard from "./components/LudoBoard";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Login Startseite */}
        <Route path="/" element={<LoginPage />} />

        {/* Lobby */}
        <Route path="/lobby" element={<LobbyPage />} />

        {/* Spielfeld / Game Board */}
        <Route path="/game" element={<LudoBoard />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
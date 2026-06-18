import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import LobbyPage from "./pages/LobbyPage";
import LevelsPage from "./pages/LevelsPage";
import RulesPage from "./pages/RulesPage";
import NotFoundPage from "./pages/NotFoundPage";
import LudoBoard from "./components/LudoBoard";

function RequireSession({ children }: { children: ReactNode }) {
  const hasSession = Boolean(localStorage.getItem("ludo-user"));

  if (!hasSession) {
    localStorage.setItem("ludo-session-expired", "true");
    return <Navigate to="/" replace />;
  }

  return children;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />

        <Route
          path="/lobby"
          element={
            <RequireSession>
              <LobbyPage />
            </RequireSession>
          }
        />

        <Route
          path="/rules"
          element={
            <RequireSession>
              <RulesPage />
            </RequireSession>
          }
        />

        <Route
          path="/levels"
          element={
            <RequireSession>
              <LevelsPage />
            </RequireSession>
          }
        />

        <Route
          path="/game"
          element={
            <RequireSession>
              <LudoBoard />
            </RequireSession>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

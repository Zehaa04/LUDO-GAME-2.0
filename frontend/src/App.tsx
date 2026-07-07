import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  ensureActiveKeycloakSession,
  hasKeycloakSessionHint,
  updateLastActivity,
} from "./auth/keycloak";
import LoginPage from "./pages/LoginPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import LobbyPage from "./pages/LobbyPage";
import LevelsPage from "./pages/LevelsPage";
import RulesPage from "./pages/RulesPage";
import NotFoundPage from "./pages/NotFoundPage";
import LudoBoard from "./components/LudoBoard";
import SettingsPage from "./pages/SettingsPage";
import LeaderboardPage from "./pages/LeaderboardPage";

function RequireSession({ children }: { children: ReactNode }) {
  const storedUser = localStorage.getItem("ludo-user");
  const isGuest =
    localStorage.getItem("ludo-guest-session") === "true" ||
    (storedUser === "Guest" && !hasKeycloakSessionHint());
  const [hasSession, setHasSession] = useState<boolean | null>(
    isGuest ? true : hasKeycloakSessionHint() ? null : false
  );

  useEffect(() => {
    if (isGuest || hasSession !== null) return;

    void ensureActiveKeycloakSession().then(setHasSession);
  }, [hasSession, isGuest]);

  if (hasSession === null) {
    return null;
  }

  if (!hasSession) {
    localStorage.setItem("ludo-session-expired", "true");
    return <Navigate to="/" replace />;
  }

  return children;
}

function useActivityTracking() {
  useEffect(() => {
    let lastUpdate = 0;
    const recordActivity = () => {
      const now = Date.now();
      if (!hasKeycloakSessionHint() || now - lastUpdate < 60000) return;
      lastUpdate = now;
      updateLastActivity();
    };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "scroll", "touchstart"];

    events.forEach((event) => window.addEventListener(event, recordActivity));
    return () => events.forEach((event) => window.removeEventListener(event, recordActivity));
  }, []);
}

function App() {
  useActivityTracking();

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />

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

        <Route
          path="/settings"
          element={
            <RequireSession>
              <SettingsPage />
            </RequireSession>
          }
        />

        <Route
          path="/leaderboard"
          element={
            <RequireSession>
              <LeaderboardPage />
            </RequireSession>
          }
        />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

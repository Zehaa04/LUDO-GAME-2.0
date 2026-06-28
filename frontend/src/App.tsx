import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  ensureActiveKeycloakSession,
  getAccessToken,
  updateLastActivity,
} from "./auth/keycloak";
import LoginPage from "./pages/LoginPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import LobbyPage from "./pages/LobbyPage";
import LevelsPage from "./pages/LevelsPage";
import RulesPage from "./pages/RulesPage";
import NotFoundPage from "./pages/NotFoundPage";
import LudoBoard from "./components/LudoBoard";

function RequireSession({ children }: { children: ReactNode }) {
  const isGuest = localStorage.getItem("ludo-user") === "Guest";
  const [hasSession, setHasSession] = useState<boolean | null>(
    isGuest ? true : getAccessToken() ? null : false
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
      if (!getAccessToken() || now - lastUpdate < 60000) return;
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

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

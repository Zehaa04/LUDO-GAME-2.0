import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  clearBackendSession,
  startKeycloakRedirect,
  type LoginMode,
} from "../auth/keycloak";
import { clearGuestIdentity, getOrCreateGuestIdentity } from "../auth/guestIdentity";
import { clearActiveGameSession } from "../game/sessionCleanup";
import "./LoginPage.css";

function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [redirecting, setRedirecting] = useState<LoginMode | null>(null);

  const handleKeycloak = async (mode: LoginMode) => {
    try {
      setError("");
      setRedirecting(mode);
      clearGuestIdentity();
      await startKeycloakRedirect(mode);
    } catch (err) {
      console.error(err);
      setRedirecting(null);
      setError("Keycloak login could not be started. Please try again later.");
    }
  };

  const handleGuest = async () => {
    await clearBackendSession();
    clearActiveGameSession();
    getOrCreateGuestIdentity();

    navigate("/lobby");
  };

  return (
    <div className="login-page">
      <div className="login-glow login-glow-blue" />
      <div className="login-glow login-glow-purple" />

      <div className="login-card">
        <div className="ludo-logo">
          <div className="logo-ring" />
          <div className="logo-dice">🎲</div>
        </div>

        <p className="login-eyebrow">Premium Ludo</p>

        <h1>Welcome back</h1>

        <p className="login-subtitle">
          Sign in with the university Keycloak realm or create a new player account.
        </p>

        <div className="login-form">
          {error && <p className="login-error">{error}</p>}

          <button
            className="login-primary-btn"
            onClick={() => handleKeycloak("login")}
            disabled={redirecting !== null}
          >
            {redirecting === "login" ? "Opening Keycloak..." : "Login with Keycloak"}
          </button>

          <button
            className="login-link-btn"
            onClick={() => handleKeycloak("reset")}
            disabled={redirecting !== null}
          >
            {redirecting === "reset" ? "Opening Keycloak..." : "Forgot password?"}
          </button>

          <button
            className="login-secondary-btn"
            onClick={() => handleKeycloak("register")}
            disabled={redirecting !== null}
          >
            {redirecting === "register" ? "Opening Keycloak..." : "Register with Keycloak"}
          </button>

          <button
            className="login-ghost-btn"
            onClick={handleGuest}
            disabled={redirecting !== null}
          >
            Continue as Guest
          </button>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;

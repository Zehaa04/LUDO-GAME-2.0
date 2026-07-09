import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { clearKeycloakSession, completeKeycloakLogin } from "../auth/keycloak";
import "./LoginPage.css";

function getLoginErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Login could not be completed. Please try again.";
}

function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");

  useEffect(() => {
    completeKeycloakLogin()
      .then(() => {
        navigate("/lobby", { replace: true });
      })
      .catch((err) => {
        console.error(err);
        clearKeycloakSession();
        setError(getLoginErrorMessage(err));
      });
  }, [navigate]);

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
        <h1>{error ? "Login failed" : "Signing you in"}</h1>

        <p className="login-subtitle">
          {error || "Please wait while Keycloak confirms your session."}
        </p>

        {error && (
          <button className="login-primary-btn" onClick={() => navigate("/", { replace: true })}>
            Back to Login
          </button>
        )}
      </div>
    </div>
  );
}

export default AuthCallbackPage;

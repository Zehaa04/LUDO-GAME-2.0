import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import "./LoginPage.css";

function LoginPage() {
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");

  const getFallbackName = () => {
    if (email.includes("@")) {
      return email.split("@")[0];
    }

    return email || "Player";
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/health`);

      if (!res.ok) {
        throw new Error("Backend is not reachable");
      }

      const data = await res.json();
      console.log("Backend response:", data);

      localStorage.setItem("ludo-user", username.trim() || getFallbackName());
      localStorage.setItem("ludo-email", email.trim());

      navigate("/lobby");
    } catch (err) {
      console.error(err);
      setError("Backend is not reachable. Please try again later.");
    }
  };

  const handleRegister = () => {
    if (!username.trim() || !email.trim() || !password.trim()) {
      setError("Please fill in all required fields.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    localStorage.setItem("ludo-user", username.trim());
    localStorage.setItem("ludo-username", username.trim());
    localStorage.setItem("ludo-email", email.trim());

    navigate("/lobby");
  };

  const handleGuest = () => {
    localStorage.setItem("ludo-user", "Guest");
    localStorage.removeItem("ludo-username");
    localStorage.removeItem("ludo-email");
    navigate("/lobby");
  };

  const switchMode = () => {
    setError("");
    setMode(mode === "login" ? "register" : "login");
  };

  return (
    <div className="login-page">
      <div className="login-glow login-glow-blue" />
      <div className="login-glow login-glow-purple" />

      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-ring" />
          <div className="login-logo-dice">{"\u25C6"}</div>
        </div>

        <p className="login-eyebrow">Premium Ludo</p>

        <h1>{mode === "login" ? "Welcome back" : "Create account"}</h1>

        <p className="login-subtitle">
          {mode === "login"
            ? "Sign in and continue to your modern Ludo lobby."
            : "Create your player profile and start playing with friends."}
        </p>

        <div className="login-form">
          {mode === "register" && (
            <>
              <label>Username</label>
              <input
                type="text"
                placeholder="Choose a username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </>
          )}

          <label>Email</label>
          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label>Password</label>
          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {mode === "register" && (
            <>
              <label>Confirm Password</label>
              <input
                type="password"
                placeholder="Repeat your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </>
          )}

          {error && <p className="login-error">{error}</p>}

          <button
            className="login-primary-btn"
            onClick={mode === "login" ? handleLogin : handleRegister}
          >
            {mode === "login" ? "Login" : "Register"}
          </button>

          <button className="login-ghost-btn" onClick={handleGuest}>
            Continue as Guest
          </button>
        </div>

        <p className="login-switch">
          {mode === "login"
            ? "Don\u2019t have an account?"
            : "Already have an account?"}{" "}
          <button onClick={switchMode}>
            {mode === "login" ? "Register" : "Login"}
          </button>
        </p>
      </div>
    </div>
  );
}

export default LoginPage;

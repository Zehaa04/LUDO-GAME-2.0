import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./LoginPage.css";

function LoginPage() {
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = () => {
    localStorage.setItem("ludo-user", email || "Player");
    navigate("/lobby");
  };

  const handleRegister = () => {
    localStorage.setItem("ludo-user", email || "New User");
    navigate("/lobby");
  };

  const handleGuest = () => {
    localStorage.setItem("ludo-user", "Guest");
    navigate("/lobby");
  };

  return (
    <div className="login-page">
      <div className="login-glow login-glow-blue" />
      <div className="login-glow login-glow-purple" />

      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-ring" />
          <div className="login-logo-dice">◆</div>
        </div>

        <p className="login-eyebrow">Premium Ludo</p>

        <h1>{mode === "login" ? "Welcome back" : "Create account"}</h1>

        <p className="login-subtitle">
          {mode === "login"
            ? "Sign in and continue to your modern Ludo lobby."
            : "Create your profile and start playing with friends."}
        </p>

        <div className="login-form">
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
            ? "Don’t have an account?"
            : "Already have an account?"}{" "}
          <button onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Register" : "Login"}
          </button>
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
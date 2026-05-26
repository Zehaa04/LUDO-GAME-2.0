import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";

function LoginPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/health`);
      const data = await res.json();

      console.log("Backend Antwort:", data);
      alert("Backend verbunden");

      navigate("/lobby");
    } catch (err) {
      console.error(err);
      alert("Backend nicht erreichbar");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        background:
          "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)",
        padding: "24px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "430px",
          background: "rgba(255,255,255,0.08)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: "24px",
          padding: "32px",
          boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <div
            style={{
              width: "72px",
              height: "72px",
              margin: "0 auto 16px auto",
              borderRadius: "20px",
              background: "linear-gradient(135deg, #3B82F6, #2563EB)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              fontSize: "28px",
              fontWeight: 700,
              boxShadow: "0 10px 25px rgba(59,130,246,0.35)",
            }}
          >
            L
          </div>

          <h1
            style={{
              color: "#F8FAFC",
              fontSize: "30px",
              fontWeight: 700,
              margin: 0,
              marginBottom: "8px",
            }}
          >
            Ludo Login
          </h1>

          <p
            style={{
              color: "#94A3B8",
              fontSize: "14px",
              margin: 0,
              lineHeight: "1.5",
            }}
          >
            Sign in to continue to your lobby and start playing.
          </p>
        </div>

        <div style={{ marginBottom: "18px" }}>
          <label
            style={{
              display: "block",
              color: "#E2E8F0",
              fontSize: "14px",
              marginBottom: "8px",
            }}
          >
            Email
          </label>

          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: "14px",
              border: "1px solid #334155",
              background: "rgba(15,23,42,0.75)",
              color: "#F8FAFC",
              fontSize: "14px",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
        </div>

        <div style={{ marginBottom: "10px" }}>
          <label
            style={{
              display: "block",
              color: "#E2E8F0",
              fontSize: "14px",
              marginBottom: "8px",
            }}
          >
            Password
          </label>

          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: "14px",
              border: "1px solid #334155",
              background: "rgba(15,23,42,0.75)",
              color: "#F8FAFC",
              fontSize: "14px",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            marginBottom: "22px",
          }}
        >
          <button
            type="button"
            style={{
              background: "transparent",
              border: "none",
              color: "#93C5FD",
              fontSize: "13px",
              cursor: "pointer",
              padding: 0,
            }}
          >
            Forgot password?
          </button>
        </div>

        <button
          onClick={handleLogin}
          style={{
            width: "100%",
            padding: "14px",
            borderRadius: "14px",
            border: "none",
            background: "#3B82F6",
            color: "white",
            fontSize: "15px",
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 10px 25px rgba(59,130,246,0.35)",
          }}
        >
          Login
        </button>

        <div
          style={{
            marginTop: "20px",
            textAlign: "center",
            color: "#94A3B8",
            fontSize: "13px",
          }}
        >
          Don&apos;t have an account?{" "}
          <button
            type="button"
            style={{
              background: "transparent",
              border: "none",
              color: "#60A5FA",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 600,
              padding: 0,
            }}
          >
            Register
          </button>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;

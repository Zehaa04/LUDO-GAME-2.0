import { useNavigate } from "react-router-dom";
import "./NotFoundPage.css";

function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <div className="not-found-dice">🎲</div>

        <p className="not-found-label">404</p>
        <h1>Page not found</h1>
        <p>
          This route does not exist. Go back to the lobby and start a new Ludo
          match.
        </p>

        <div className="not-found-actions">
          <button onClick={() => navigate("/lobby")}>Back to Lobby</button>
          <button onClick={() => navigate("/")}>Login</button>
        </div>
      </div>
    </main>
  );
}

export default NotFoundPage;

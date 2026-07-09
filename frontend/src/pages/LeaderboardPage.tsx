import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../config";
import "./LeaderboardPage.css";

type LeaderboardEntry = {
  rank: number;
  nickname: string;
  xp: number;
  score: number;
};

type LeaderboardResponse = {
  top5: LeaderboardEntry[];
  requestingPlayer: LeaderboardEntry | null;
};

function isGuestNickname(value: string | null | undefined): boolean {
  return Boolean(value && /^Guest(?:-[A-Z0-9]+)?$/i.test(value));
}

function LeaderboardPage() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [requestingPlayer, setRequestingPlayer] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const nickname = useMemo(() => {
    return localStorage.getItem("ludo-user") || "";
  }, []);
  const isGuestUser = isGuestNickname(nickname);

  useEffect(() => {
    const loadLeaderboard = async () => {
      try {
        setLoading(true);
        const endpoint = nickname && !isGuestUser
          ? `${API_BASE_URL}/api/leaderboard/global?nickname=${encodeURIComponent(nickname)}`
          : `${API_BASE_URL}/api/leaderboard/global`;

        const response = await fetch(endpoint, {
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error("Unable to load leaderboard");
        }

        const data: LeaderboardResponse = await response.json();
        setEntries(data.top5 ?? []);
        setRequestingPlayer(data.requestingPlayer ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load leaderboard");
      } finally {
        setLoading(false);
      }
    };

    void loadLeaderboard();
  }, [nickname]);

  return (
    <div className="leaderboard-page">
      <div className="leaderboard-card">
        <div className="leaderboard-header">
          <div>
            <p className="eyebrow">Leaderboard</p>
            <h1>Top 5 Players</h1>
            <p className="leaderboard-subtitle">
              {nickname && !isGuestUser
                ? `Your personal rank is highlighted for ${nickname}.`
                : "Guest players see the global top 5 ranking."}
            </p>
          </div>
          <button className="ghost-btn" onClick={() => navigate("/lobby")}>Back to Lobby</button>
        </div>

        {loading && <p className="leaderboard-state">Loading leaderboard...</p>}
        {error && <p className="leaderboard-state leaderboard-error">{error}</p>}

        {!loading && !error && (
          <>
            <div className="leaderboard-list">
              {entries.map((entry) => {
                const isCurrentUser = nickname && !isGuestUser && entry.nickname === nickname;
                return (
                  <div className={`leaderboard-row ${isCurrentUser ? "is-current" : ""}`} key={entry.rank}>
                    <div className="leaderboard-rank">#{entry.rank}</div>
                    <div className="leaderboard-name-wrap">
                      <div className="leaderboard-name">{entry.nickname}</div>
                      {isCurrentUser && <span className="leaderboard-badge">You</span>}
                    </div>
                    <div className="leaderboard-meta">
                      <span>{entry.xp} XP</span>
                      <span>{entry.score} Score</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {requestingPlayer && (
              <div className="leaderboard-requesting">
                <p>Your Rank</p>
                <div className="leaderboard-row is-current">
                  <div className="leaderboard-rank">#{requestingPlayer.rank}</div>
                  <div className="leaderboard-name-wrap">
                    <div className="leaderboard-name">{requestingPlayer.nickname}</div>
                  </div>
                  <div className="leaderboard-meta">
                    <span>{requestingPlayer.xp} XP</span>
                    <span>{requestingPlayer.score} Score</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default LeaderboardPage;

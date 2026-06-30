import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { clearKeycloakSession, hasKeycloakSessionHint } from "../auth/keycloak";
import { API_BASE_URL } from "../config";
import "./SettingsPage.css";

function SettingsPage() {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const authenticated = hasKeycloakSessionHint();

  const deleteAccount = async () => {
    if (confirmation !== "DELETE") {
      setError("Type DELETE to confirm.");
      return;
    }

    setDeleting(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE_URL.replace(/\/$/, "")}/api/account`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error || "Account deletion failed.");
      }

      clearKeycloakSession();
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Account deletion failed.");
      setDeleting(false);
    }
  };

  return (
    <div className="settings-page">
      <main className="settings-panel">
        <div className="settings-heading">
          <div>
            <p>Account</p>
            <h1>Settings</h1>
          </div>
          <button className="settings-back" onClick={() => navigate("/lobby")}>Back</button>
        </div>

        {!authenticated ? (
          <section className="settings-section">
            <h2>Guest session</h2>
            <p>Guest sessions do not have an account to delete.</p>
          </section>
        ) : (
          <section className="settings-danger">
            <h2>Delete account</h2>
            <p>This permanently removes your profile, lobby memberships, statistics and game history.</p>

            {!confirming ? (
              <button className="delete-account-button" onClick={() => setConfirming(true)}>
                Delete account
              </button>
            ) : (
              <div className="delete-confirmation">
                <label htmlFor="delete-confirmation">Type DELETE to confirm</label>
                <input
                  id="delete-confirmation"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  disabled={deleting}
                  autoComplete="off"
                />
                {error && <p className="settings-error">{error}</p>}
                <div className="settings-actions">
                  <button
                    className="delete-account-button"
                    onClick={deleteAccount}
                    disabled={deleting}
                  >
                    {deleting ? "Deleting..." : "Delete permanently"}
                  </button>
                  <button
                    className="settings-cancel"
                    onClick={() => {
                      setConfirming(false);
                      setConfirmation("");
                      setError("");
                    }}
                    disabled={deleting}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default SettingsPage;

import { useNavigate } from "react-router-dom";
import { getLevelSettings } from "../game/ludoRules";
import "./LevelsPage.css";

const levels = [
  {
    level: 0,
    title: "Level 0",
    subtitle: "Basic Game",
    rules: ["Normal dice", "Capturing", "Safe spaces", "Barriers"],
  },
  {
    level: 1,
    title: "Level 1",
    subtitle: "Random Events",
    rules: ["Basic Game", "Random Events"],
  },
  {
    level: 2,
    title: "Level 2",
    subtitle: "No Safe Spaces",
    rules: ["Random Events", "No Safe Spaces"],
  },
  {
    level: 3,
    title: "Level 3",
    subtitle: "Friendly Fire",
    rules: ["No Safe Spaces", "Friendly Fire"],
  },
  {
    level: 4,
    title: "Level 4",
    subtitle: "Restricted Movement",
    rules: ["Friendly Fire", "Restricted Movement"],
  },
];

export default function LevelsPage() {
  const navigate = useNavigate();

  const handleSelectLevel = (level: number) => {
    const settings = getLevelSettings(level);

    localStorage.setItem("ludo-level", String(level));
    localStorage.setItem("ludo-settings", JSON.stringify(settings));

    navigate("/game");
  };

  return (
    <div className="levels-page">
      <div className="levels-header">
        <h1>Choose Game Level</h1>
        <p>Select the difficulty and rule set for your game.</p>
      </div>

      <div className="levels-grid">
        {levels.map((item) => (
          <button
            key={item.level}
            className="level-card"
            onClick={() => handleSelectLevel(item.level)}
          >
            <span className="level-number">{item.title}</span>
            <h2>{item.subtitle}</h2>

            <ul>
              {item.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </button>
        ))}
      </div>
    </div>
  );
}
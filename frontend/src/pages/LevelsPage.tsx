import { useNavigate } from "react-router-dom";
import { getLevelSettings } from "../game/ludoRules";
import "./LevelsPage.css";

const levels = [
  {
    level: 0,
    title: "Level 0",
    subtitle: "Basic Game",
    iconText: "D6",
    difficulty: "Beginner",
    description: "Classic Ludo rules with dice rolls, captures, safe spaces and barriers.",
    rules: ["Normal dice", "Capturing", "Safe spaces", "Barriers"],
  },
  {
    level: 1,
    title: "Level 1",
    subtitle: "Random Events",
    iconText: "EV",
    difficulty: "Easy",
    description: "A classic match with surprise events that can change the game at any moment.",
    rules: ["Basic Game", "Random Events"],
  },
  {
    level: 2,
    title: "Level 2",
    subtitle: "No Safe Spaces",
    iconText: "NS",
    difficulty: "Medium",
    description: "Safe spaces are removed, so every field can become dangerous.",
    rules: ["Random Events", "No Safe Spaces"],
  },
  {
    level: 3,
    title: "Level 3",
    subtitle: "Friendly Fire",
    iconText: "FF",
    difficulty: "Hard",
    description: "Your own pieces can block or capture each other, making the game more tactical.",
    rules: ["No Safe Spaces", "Friendly Fire"],
  },
  {
    level: 4,
    title: "Level 4",
    subtitle: "Restricted Movement",
    iconText: "RM",
    difficulty: "Expert",
    description: "The hardest rule set with limited movement and maximum strategy.",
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
    <main className="levels-page">
      <section className="levels-hero">
        <span className="levels-kicker">Ludo Challenge</span>
        <h1>Choose Game Level</h1>
        <p>Select your difficulty and rule set before jumping into the match.</p>
      </section>

      <section className="levels-grid" aria-label="Game levels">
        {levels.map((item) => (
          <button
            key={item.level}
            type="button"
            className={`level-card level-card-${item.level}`}
            onClick={() => handleSelectLevel(item.level)}
          >
            <div className="level-card-top">
              <span className="level-icon">{item.iconText}</span>
              <span className="level-number">{item.title}</span>
            </div>

            <div className="level-card-content">
              <span className="level-difficulty">{item.difficulty}</span>
              <h2>{item.subtitle}</h2>
              <p>{item.description}</p>
            </div>

            <ul className="level-rules">
              {item.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>

            <span className="level-action">Play this level</span>
          </button>
        ))}
      </section>
    </main>
  );
}

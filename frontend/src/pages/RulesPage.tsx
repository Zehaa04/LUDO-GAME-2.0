import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./RulesPage.css";

type RulesContent = {
  title: string;
  objective: string;
  setup: string;
  dice_roll: string;
  movement: string;
  safe_zones: string;
  capture: string;
  winning: string;
};

const languages = [
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch" },
  { code: "tr", label: "Türkçe" },
];

const fallbackRules: RulesContent = {
  title: "Ludo Rules",
  objective: "Be the first to get all 4 pieces home.",
  setup: "Each player places 4 pieces in their base.",
  dice_roll: "Roll 1-6. You must roll 6 to exit the base.",
  movement: "Pieces move clockwise based on the dice value.",
  safe_zones: "Star squares are safe from capture.",
  capture: "Land on an opponent to send their piece home.",
  winning: "The first player to get all pieces home wins.",
};

function RulesPage() {
  const navigate = useNavigate();

  const [language, setLanguage] = useState(() => {
    return localStorage.getItem("ludo-rules-language") || "en";
  });

  const [rules, setRules] = useState<RulesContent>(fallbackRules);

  useEffect(() => {
    localStorage.setItem("ludo-rules-language", language);

    fetch(`/rules/${language}.json`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Rules file not found");
        }

        return response.json();
      })
      .then((data: RulesContent) => setRules(data))
      .catch(() => setRules(fallbackRules));
  }, [language]);

  return (
    <div className="rules-page">
      <div className="rules-glow rules-glow-blue" />
      <div className="rules-glow rules-glow-purple" />

      <header className="rules-header">
        <div>
          <p className="rules-eyebrow">Game Guide</p>
          <h1>{rules.title}</h1>
          <p>
            Read the basic Ludo rules before creating or joining a match.
          </p>
        </div>

        <div className="rules-actions">
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            aria-label="Select language"
          >
            {languages.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>

          <button onClick={() => navigate("/lobby")}>Back to Lobby</button>
        </div>
      </header>

      <main className="rules-card">
        <section>
          <span>01</span>
          <h2>Objective</h2>
          <p>{rules.objective}</p>
        </section>

        <section>
          <span>02</span>
          <h2>Setup</h2>
          <p>{rules.setup}</p>
        </section>

        <section>
          <span>03</span>
          <h2>Dice Roll</h2>
          <p>{rules.dice_roll}</p>
        </section>

        <section>
          <span>04</span>
          <h2>Movement</h2>
          <p>{rules.movement}</p>
        </section>

        <section>
          <span>05</span>
          <h2>Safe Zones</h2>
          <p>{rules.safe_zones}</p>
        </section>

        <section>
          <span>06</span>
          <h2>Capture</h2>
          <p>{rules.capture}</p>
        </section>

        <section>
          <span>07</span>
          <h2>Winning</h2>
          <p>{rules.winning}</p>
        </section>
      </main>
    </div>
  );
}

export default RulesPage;

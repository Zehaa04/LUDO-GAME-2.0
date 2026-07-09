import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./RulesPage.css";

type LanguageCode = "en" | "de" | "tr" | "ru" | "es" | "ar" | "hi";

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

type UiText = {
  eyebrow: string;
  subtitle: string;
  backToLobby: string;
  sections: {
    objective: string;
    setup: string;
    dice_roll: string;
    movement: string;
    safe_zones: string;
    capture: string;
    winning: string;
  };
};

const languages: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch" },
  { code: "tr", label: "Türkçe" },
  { code: "ru", label: "Русский" },
  { code: "es", label: "Español" },
  { code: "ar", label: "العربية" },
  { code: "hi", label: "हिन्दी" },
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

const uiTexts: Record<LanguageCode, UiText> = {
  en: {
    eyebrow: "Game Guide",
    subtitle: "Read the basic Ludo rules before creating or joining a match.",
    backToLobby: "Back to Lobby",
    sections: {
      objective: "Objective",
      setup: "Setup",
      dice_roll: "Dice Roll",
      movement: "Movement",
      safe_zones: "Safe Zones",
      capture: "Capture",
      winning: "Winning",
    },
  },
  de: {
    eyebrow: "Spielanleitung",
    subtitle: "Lies die wichtigsten Ludo-Regeln, bevor du ein Spiel erstellst oder beitrittst.",
    backToLobby: "Zurück zur Lobby",
    sections: {
      objective: "Ziel",
      setup: "Vorbereitung",
      dice_roll: "Würfeln",
      movement: "Bewegung",
      safe_zones: "Sichere Felder",
      capture: "Schlagen",
      winning: "Gewinnen",
    },
  },
  tr: {
    eyebrow: "Oyun Rehberi",
    subtitle: "Bir oyun oluşturmadan veya katılmadan önce temel Ludo kurallarını oku.",
    backToLobby: "Lobiye Dön",
    sections: {
      objective: "Amaç",
      setup: "Hazırlık",
      dice_roll: "Zar Atma",
      movement: "Hareket",
      safe_zones: "Güvenli Alanlar",
      capture: "Rakibi Yakalama",
      winning: "Kazanma",
    },
  },
  ru: {
    eyebrow: "Руководство по игре",
    subtitle: "Прочитайте основные правила Ludo перед созданием игры или входом в матч.",
    backToLobby: "Назад в лобби",
    sections: {
      objective: "Цель",
      setup: "Подготовка",
      dice_roll: "Бросок кубика",
      movement: "Движение",
      safe_zones: "Безопасные клетки",
      capture: "Захват",
      winning: "Победа",
    },
  },
  es: {
    eyebrow: "Guía del juego",
    subtitle: "Lee las reglas básicas de Ludo antes de crear o unirte a una partida.",
    backToLobby: "Volver al lobby",
    sections: {
      objective: "Objetivo",
      setup: "Preparación",
      dice_roll: "Tirada de dado",
      movement: "Movimiento",
      safe_zones: "Zonas seguras",
      capture: "Captura",
      winning: "Victoria",
    },
  },
  ar: {
    eyebrow: "دليل اللعبة",
    subtitle: "اقرأ قواعد لعبة لودو الأساسية قبل إنشاء مباراة أو الانضمام إليها.",
    backToLobby: "العودة إلى اللوبي",
    sections: {
      objective: "الهدف",
      setup: "الإعداد",
      dice_roll: "رمي النرد",
      movement: "الحركة",
      safe_zones: "المناطق الآمنة",
      capture: "إخراج الخصم",
      winning: "الفوز",
    },
  },
  hi: {
    eyebrow: "गेम गाइड",
    subtitle: "मैच बनाने या जुड़ने से पहले लूडो के बुनियादी नियम पढ़ें।",
    backToLobby: "लॉबी में वापस जाएँ",
    sections: {
      objective: "उद्देश्य",
      setup: "तैयारी",
      dice_roll: "पासा फेंकना",
      movement: "चलना",
      safe_zones: "सुरक्षित खाने",
      capture: "विरोधी को मारना",
      winning: "जीतना",
    },
  },
};

function RulesPage() {
  const navigate = useNavigate();

  const [language, setLanguage] = useState<LanguageCode>(() => {
    const savedLanguage = localStorage.getItem("ludo-rules-language") as LanguageCode | null;

    if (
      savedLanguage === "en" ||
      savedLanguage === "de" ||
      savedLanguage === "tr" ||
      savedLanguage === "ru" ||
      savedLanguage === "es" ||
      savedLanguage === "ar" ||
      savedLanguage === "hi"
    ) {
      return savedLanguage;
    }

    return "en";
  });

  const [rules, setRules] = useState<RulesContent>(fallbackRules);

  const text = uiTexts[language];
  const isRtl = language === "ar";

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
    <div className={`rules-page ${isRtl ? "rules-page-rtl" : ""}`}>
      <div className="rules-glow rules-glow-blue" />
      <div className="rules-glow rules-glow-purple" />

      <header className="rules-header">
        <div>
          <p className="rules-eyebrow">{text.eyebrow}</p>
          <h1>{rules.title}</h1>
          <p>{text.subtitle}</p>
        </div>

        <div className="rules-actions">
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value as LanguageCode)}
            aria-label="Select language"
          >
            {languages.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>

          <button onClick={() => navigate("/lobby")}>{text.backToLobby}</button>
        </div>
      </header>

      <main className="rules-card">
        <section>
          <span>01</span>
          <h2>{text.sections.objective}</h2>
          <p>{rules.objective}</p>
        </section>

        <section>
          <span>02</span>
          <h2>{text.sections.setup}</h2>
          <p>{rules.setup}</p>
        </section>

        <section>
          <span>03</span>
          <h2>{text.sections.dice_roll}</h2>
          <p>{rules.dice_roll}</p>
        </section>

        <section>
          <span>04</span>
          <h2>{text.sections.movement}</h2>
          <p>{rules.movement}</p>
        </section>

        <section>
          <span>05</span>
          <h2>{text.sections.safe_zones}</h2>
          <p>{rules.safe_zones}</p>
        </section>

        <section>
          <span>06</span>
          <h2>{text.sections.capture}</h2>
          <p>{rules.capture}</p>
        </section>

        <section>
          <span>07</span>
          <h2>{text.sections.winning}</h2>
          <p>{rules.winning}</p>
        </section>
      </main>
    </div>
  );
}

export default RulesPage;

import { createRoot } from "react-dom/client";
import App from "./App";

import "./styles/index.css";
import "./styles/theme.css";
import "./styles/accessibility.css";
import "./styles/responsive.css";

createRoot(document.getElementById("root")!).render(<App />);
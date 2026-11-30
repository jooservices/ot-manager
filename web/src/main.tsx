import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/roboto/latin-ext-400.css";
import "@fontsource/roboto/latin-ext-500.css";
import "@fontsource/roboto/latin-ext-700.css";
import "@fontsource/roboto/vietnamese-400.css";
import "@fontsource/roboto/vietnamese-500.css";
import "@fontsource/roboto/vietnamese-700.css";
import "./styles.css";
import { Gate } from "./components/Gate";
import { Quiz } from "./components/Quiz";
import { AppProvider } from "./state/AppState";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <Gate>
      <AppProvider>
        <Quiz>
          <App />
        </Quiz>
      </AppProvider>
    </Gate>
  </StrictMode>,
);

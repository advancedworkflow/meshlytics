import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { createClient } from "meshlytics";
import { MeshlyticsProvider } from "@meshlytics/react-router";
import { App } from "./App";

// With VITE_MESHLYTICS_KEY set (see .env.example), events go to Meshlytics
// Cloud; VITE_MESHLYTICS_HOST points at a local instance. Without a key,
// events are only logged to the console.
const meshlytics = createClient({
  debug: true,
  projectKey: import.meta.env.VITE_MESHLYTICS_KEY || undefined,
  host: import.meta.env.VITE_MESHLYTICS_HOST || undefined,
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <MeshlyticsProvider client={meshlytics}>
        <App />
      </MeshlyticsProvider>
    </BrowserRouter>
  </StrictMode>,
);

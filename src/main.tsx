import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { shouldUseDemoMode } from "./demo/isDemoMode";
import "./index.css";

const root = createRoot(document.getElementById("root")!);
const app = shouldUseDemoMode(window.location.search, import.meta.env)
  ? import("./DemoApp")
  : import("./App.tsx");

app.then(({ default: App }) => {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});

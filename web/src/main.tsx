import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/dancing-script/600.css"; // typed signatures
import "./index.css";
import App from "./App";


createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

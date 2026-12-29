import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./styles/botones.css";
import "./styles/checkbox.css";
import "./styles/select.css";
import "./styles/tablas.css";
import "./styles/movil.css";
import "./styles/temaMinimal.css"; // tema Minimalista (solo con html[data-tema=minimal])
import { aplicarTema } from "./utils/tema";

aplicarTema(); // el tema que eligió este navegador (menú de perfil → Tema)
import "./utils/instalarApp"; // guarda el aviso de "Instalar app" de Chrome para el botón Descargar app

// para que Chrome ofrezca "Instalar app" (tablet, celular y PC); ver public/sw.js
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
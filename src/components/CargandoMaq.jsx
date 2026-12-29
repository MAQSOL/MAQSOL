import "./CargandoMaq.css";
import { estiloCarga } from "../utils/pantallaCarga";

// pantalla de carga, del color del sistema (--acento). El estilo se elige en
// Configuración → Apariencia → Pantalla de carga.
// Animaciones basadas en Uiverse.io: mobinkakei (bolitas), satyamchaudharydev (barra), dovatgabriel (balancín), dilmurod_3869 (máquina)
export function AnimacionCarga({ estilo }) {
  if (estilo === "barra") return <div className="cmaq-barra" aria-hidden="true" />;
  if (estilo === "maquina") {
    return (
      <div className="cmaq-maquina" aria-hidden="true">
        <div className="slide"><i /></div>
        <div className="paper" />
        <div className="keyboard" />
      </div>
    );
  }
  if (estilo === "balancin") {
    return (
      <div className="cmaq-balancin" aria-hidden="true">
        <div className="cmaq-tabla"><div className="cmaq-pelota" /></div>
      </div>
    );
  }
  return (
    <div className="cmaq-bolitas" aria-hidden="true">
      <span className="cmaq-bolita" />
      <span className="cmaq-bolita" />
      <span className="cmaq-bolita" />
      <span className="cmaq-sombra" />
      <span className="cmaq-sombra" />
      <span className="cmaq-sombra" />
    </div>
  );
}

export default function CargandoMaq({ texto = "Cargando…" }) {
  return (
    <div className="cmaq-loader" role="status" aria-live="polite">
      <AnimacionCarga estilo={estiloCarga()} />
      {texto && <p className="cmaq-texto">{texto}</p>}
    </div>
  );
}

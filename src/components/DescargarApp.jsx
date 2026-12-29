// Botón "Descargar app" del Panel: instala MAQSISTEM en el celular, la tablet o la PC.
// En Chrome abre la ventanita de instalar; en iPhone (o si Chrome todavía no la ofrece) explica los pasos.
// Si ya se abrió como app, no se muestra.
import { useEffect, useState } from "react";
import { yaInstalada, puedeInstalar, escucharInstalar, instalar, esIOS } from "../utils/instalarApp";

const paso = { display: "flex", gap: 10, alignItems: "flex-start", margin: "0 0 12px", fontSize: 15, lineHeight: 1.4 };
const num = { flex: "0 0 26px", height: 26, background: "var(--acento)", color: "#fff", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" };

// paraOperador: el botón grande del QR de las máquinas y de "Soy operador"; instala la app que abre en /operador
// compacto: botón chico de los accesos rápidos de Inicio (estilo .accion-rapida de App.css)
export default function DescargarApp({ paraOperador = false, compacto = false }) {
  const [, setVersion] = useState(0);
  const [ayuda, setAyuda] = useState(false);
  useEffect(() => escucharInstalar(() => setVersion((n) => n + 1)), []);

  if (yaInstalada()) return null;

  const tocar = async () => {
    if (puedeInstalar()) { await instalar(); return; }
    setAyuda(true);
  };
  const ios = esIOS();
  const sitio = paraOperador ? "maqsol.vercel.app/operador" : "maqsol.vercel.app";
  const nombreApp = paraOperador ? "MAQSOL Operador" : "MAQSISTEM";
  const pasos = ios
    ? [
        paraOperador
          ? <>Abre <a href="/operador"><b>{sitio}</b></a> en <b>Safari</b> (en Chrome de iPhone no se puede).</>
          : <>Abre <b>{sitio}</b> en <b>Safari</b> (en Chrome de iPhone no se puede).</>,
        <>Toca el botón <b>Compartir</b> (el cuadro con la flecha hacia arriba <b>⬆</b>), abajo o arriba de la pantalla.</>,
        <>Elige <b>“Agregar a pantalla de inicio”</b> y toca <b>Agregar</b>.</>,
      ]
    : [
        <>En <b>Chrome</b>, toca los <b>tres puntos ⋮</b> de arriba a la derecha.</>,
        <>Elige <b>“Instalar app”</b> o <b>“Agregar a la pantalla principal”</b>.</>,
        <>Toca <b>Instalar</b>. Aparece el ícono de {nombreApp} junto a tus apps.</>,
      ];

  const icono = (
    <svg viewBox="0 0 24 24" width={paraOperador ? 22 : 17} height={paraOperador ? 22 : 17} aria-hidden="true">
      <path d="M17 1H7C5.9 1 5 1.9 5 3v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-2-2-2zm0 18H7V5h10v14zm-5-2l4-4h-3V7h-2v6H8l4 4z" fill="currentColor" />
    </svg>
  );

  return (
    <>
      <button type="button" className={compacto ? "accion-rapida" : "btn-sys btn-azul-claro"} onClick={tocar} title={`Instalar ${nombreApp} como app`}
        style={compacto ? undefined : paraOperador
          ? { display: "flex", alignItems: "center", justifyContent: "center", gap: 10, width: "100%", boxSizing: "border-box", padding: "14px 16px", fontSize: 16, fontWeight: 800 }
          : { display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px", fontSize: 13.5, whiteSpace: "nowrap" }}>
        {compacto ? <span className="accion-icono">{icono}</span> : icono}
        {compacto ? <span className="accion-texto">Descargar app</span> : paraOperador ? "Descargar la app" : "Descargar app"}
      </button>

      {ayuda && (
        <div onClick={() => setAyuda(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 3000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div role="dialog" aria-label="Descargar app" onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", width: "100%", maxWidth: 420, padding: 24, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left", boxSizing: "border-box" }}>
            <h3 style={{ margin: "0 0 4px" }}>Descargar {nombreApp}</h3>
            <p style={{ margin: "0 0 16px", color: "#888", fontSize: 13.5 }}>
              {ios ? "En iPhone se instala desde Safari:" : "Instálala desde el menú de Chrome:"}
            </p>
            {pasos.map((t, i) => (
              <div key={i} style={paso}><span style={num}>{i + 1}</span><span>{t}</span></div>
            ))}
            {!ios && <p style={{ margin: "4px 0 16px", color: "#999", fontSize: 12.5 }}>Si no aparece “Instalar app”, recarga la página y espera unos segundos.</p>}
            <button type="button" className="btn-sys" style={{ width: "100%", padding: "10px 0" }} onClick={() => setAyuda(false)}>Entendido</button>
          </div>
        </div>
      )}
    </>
  );
}

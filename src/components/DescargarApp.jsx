import { createPortal } from "react-dom";
// Botón "Descargar app" del Panel: instala MAQSISTEM en el celular, la tablet o la PC.
// En Chrome abre la ventanita de instalar; en iPhone (o si Chrome todavía no la ofrece) explica los pasos.
// Si ya se abrió como app, no se muestra.
import { useEffect, useState } from "react";
import { yaInstalada, puedeInstalar, escucharInstalar, instalar, esIOS } from "../utils/instalarApp";


// paraOperador: el botón grande del QR de las máquinas y de "Soy operador"; instala la app que abre en /operador
// compacto: botón chico de los accesos rápidos de Inicio (estilo .accion-rapida de App.css)
// enMenu: botón chico de la cabecera del menú lateral
export default function DescargarApp({ paraOperador = false, compacto = false, enMenu = false }) {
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
  // pasos cortos (la ventanita se ve en App.css: .app-ayuda)
  const pasos = ios
    ? [
        paraOperador
          ? <>Abre <a href="/operador"><b>{sitio}</b></a> en <b>Safari</b></>
          : <>Abre <b>{sitio}</b> en <b>Safari</b></>,
        <>Toca <b>Compartir ⬆</b></>,
        <>Elige <b>Agregar a inicio</b></>,
      ]
    : [
        <>Toca <b>⋮</b> arriba a la derecha</>,
        <>Elige <b>Instalar app</b></>,
        <>Toca <b>Instalar</b></>,
      ];

  const icono = (
    <svg viewBox="0 0 24 24" width={paraOperador ? 22 : 17} height={paraOperador ? 22 : 17} aria-hidden="true">
      <path d="M17 1H7C5.9 1 5 1.9 5 3v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-2-2-2zm0 18H7V5h10v14zm-5-2l4-4h-3V7h-2v6H8l4 4z" fill="currentColor" />
    </svg>
  );

  const ventana = (
    <div className="app-ayuda-fondo" onClick={() => setAyuda(false)}>
      <div className="app-ayuda" role="dialog" aria-label={`Descargar ${nombreApp}`} onClick={(e) => e.stopPropagation()}>
        <span className="app-ayuda-icono">{icono}</span>
        <h3>Descargar {nombreApp}</h3>
        <ol>
          {pasos.map((p, i) => <li key={i}><span>{i + 1}</span><p>{p}</p></li>)}
        </ol>
        <button type="button" className="app-ayuda-ok" onClick={() => setAyuda(false)}>Listo</button>
      </div>
    </div>
  );

  if (enMenu) {
    return (
      <>
        <button type="button" className="sb-rapida" onClick={tocar} title={`Instalar ${nombreApp} como app`}>
          {icono}<span>App</span>
        </button>
        {ayuda && createPortal(ventana, document.body)}
      </>
    );
  }

  return (
    <>
      <button type="button" className={compacto ? "accion-rapida sin-icono" : "btn-sys btn-azul-claro"} onClick={tocar} title={`Instalar ${nombreApp} como app`}
        style={compacto ? undefined : paraOperador
          ? { display: "flex", alignItems: "center", justifyContent: "center", gap: 10, width: "100%", boxSizing: "border-box", padding: "14px 16px", fontSize: 16, fontWeight: 800 }
          : { display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px", fontSize: 13.5, whiteSpace: "nowrap" }}>
        {compacto ? <span className="accion-icono solo-celular">{icono}</span> : icono}
        {compacto ? <span className="accion-texto">Descargar app</span> : paraOperador ? "Descargar la app" : "Descargar app"}
      </button>

      {ayuda && createPortal(ventana, document.body)}
    </>
  );
}

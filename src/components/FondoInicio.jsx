// Capa del fondo de Inicio y el panel para cambiarlo (foto, fondos prediseñados, vidrio y desenfoque).
import { useEffect, useRef, useState } from "react";
import { FONDOS, VIDRIO_INICIAL } from "../hooks/useFondoInicio";

export function CapaFondo({ fondo }) {
  if (!fondo.activo) return null;
  return <div className="fondo-inicio" aria-hidden="true" style={{ backgroundImage: fondo.imagen }} />;
}

export function BotonFondo({ fondo }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); };
    const esc = (e) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); };
  }, [abierto]);

  return (
    <div className="fondo-control" ref={caja}>
      <button type="button" className="btn-fondo" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" />
        </svg>
        Fondo
      </button>

      {abierto && (
        <div className="fondo-panel" role="dialog" aria-label="Fondo de Inicio">
          <ControlesFondo fondo={fondo} />
        </div>
      )}
    </div>
  );
}

// fondo prediseñado o foto, prender/apagar, vidrio y desenfoque
export function ControlesFondo({ fondo }) {
  const input = useRef(null);
  const { ajustes: a, cambiar } = fondo;
  return (
    <>
      <div className="fondo-fila">
        <strong>Fondo de Inicio</strong>
        <label className="fondo-switch">
          <input type="checkbox" checked={fondo.activo} onChange={(e) => cambiar({ encendido: e.target.checked }, true)} />
          <span>{fondo.activo ? "Encendido" : "Apagado"}</span>
        </label>
      </div>

      <div className="fondo-opciones">
        {Object.entries(FONDOS).map(([id, p]) => (
          <button key={id} type="button" className={"fondo-opcion" + (a.preset === id ? " sel" : "")}
            style={{ backgroundImage: p.mini ? `url("${p.mini}")` : p.css }} onClick={() => cambiar({ preset: id, encendido: true }, true)}
            title={p.nombre} aria-label={p.nombre} aria-pressed={a.preset === id} />
        ))}
        <button type="button" className={"fondo-opcion foto" + (a.preset === "foto" ? " sel" : "")}
          style={fondo.urlFoto ? { backgroundImage: `url("${fondo.urlFoto}")` } : undefined}
          onClick={() => (fondo.urlFoto ? cambiar({ preset: "foto", encendido: true }, true) : input.current?.click())}
          title="Tu foto" aria-label="Tu foto" aria-pressed={a.preset === "foto"}>
          {!fondo.urlFoto && <span>+</span>}
        </button>
      </div>
      <button type="button" className="fondo-subir" onClick={() => input.current?.click()} disabled={fondo.subiendo}>
        {fondo.subiendo ? "Subiendo…" : fondo.urlFoto ? "Cambiar mi foto" : "Subir mi foto"}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; fondo.subirFoto(x); }} />

      <label className="fondo-rango">
        <span>Vidrio <small>{a.alfa < 35 ? "transparente" : a.alfa > 70 ? "sólido" : "medio"}</small></span>
        <input type="range" min="35" max="92" value={a.alfa} onChange={(e) => cambiar({ alfa: Number(e.target.value) })} />
      </label>
      <label className="fondo-rango">
        <span>Desenfoque <small>{a.blur} px</small></span>
        <input type="range" min="0" max="40" value={a.blur} onChange={(e) => cambiar({ blur: Number(e.target.value) })} />
      </label>
      <button type="button" className="fondo-reset" onClick={() => cambiar({ ...VIDRIO_INICIAL }, true)}>Restablecer vidrio</button>
    </>
  );
}

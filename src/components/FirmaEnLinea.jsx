import { useEffect, useRef, useState } from "react";

// Recuadro para firmar con el dedo dentro de un formulario.
// valor: "data:image/png;base64,..." o "". La firma solo se entrega al tocar "Guardar firma";
// ya guardada queda fija (imagen) para que no se modifique sin querer.
// onPendiente(true/false): hay trazos que todavía no se guardan.
export default function FirmaEnLinea({ valor, onCambio, onPendiente, deshabilitado = false, alto = 160 }) {
  const lienzo = useRef(null);
  const dibujando = useRef(false);
  const ultimo = useRef(null);
  const [firmando, setFirmando] = useState(!valor);
  const [hayTrazo, setHayTrazo] = useState(false);

  useEffect(() => {
    if (!firmando) return;
    const c = lienzo.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.width = Math.round(r.width);
    c.height = alto;
    const g = c.getContext("2d");
    g.lineWidth = 2.4;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#111";
  }, [firmando, alto]);

  const marcarTrazo = (v) => { setHayTrazo(v); onPendiente?.(v); };
  const punto = (e) => {
    const r = lienzo.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const bajar = (e) => {
    if (deshabilitado) return;
    e.preventDefault();
    lienzo.current.setPointerCapture?.(e.pointerId);
    dibujando.current = true;
    ultimo.current = punto(e);
  };
  const mover = (e) => {
    if (!dibujando.current) return;
    e.preventDefault();
    const g = lienzo.current.getContext("2d");
    const [x, y] = punto(e);
    g.beginPath();
    g.moveTo(...ultimo.current);
    g.lineTo(x, y);
    g.stroke();
    ultimo.current = [x, y];
    if (!hayTrazo) marcarTrazo(true);
  };
  const subir = () => { dibujando.current = false; };
  const borrar = () => {
    const c = lienzo.current;
    if (c) c.getContext("2d").clearRect(0, 0, c.width, c.height);
    marcarTrazo(false);
  };
  const guardar = () => {
    onCambio(lienzo.current.toDataURL("image/png"));
    marcarTrazo(false);
    setFirmando(false);
  };

  const marco = { width: "100%", height: alto, border: "2px dashed #c8c8c8", background: "#fafafa", boxSizing: "border-box", display: "block" };
  const boton = (fondo, color, borde) => ({ flex: 1, padding: "13px 10px", background: fondo, color, border: `2px solid ${borde}`, borderRadius: 0, fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" });

  if (!firmando && valor) {
    return (
      <div>
        <div style={{ position: "relative" }}>
          <img src={valor} alt="Firma" style={{ ...marco, objectFit: "contain", background: "#fff", border: "2px solid #1f8b4c" }} />
          <span style={{ position: "absolute", top: 6, right: 8, fontSize: 11.5, fontWeight: 800, color: "#1f8b4c" }}>✓ Firma guardada</span>
        </div>
        {!deshabilitado && (
          <button type="button" onClick={() => { setFirmando(true); onCambio(""); }} style={{ ...boton("#fff", "#b00020", "#b00020"), width: "100%", marginTop: 8 }}>
            Borrar y firmar de nuevo
          </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <canvas ref={lienzo} style={{ ...marco, touchAction: "none", cursor: deshabilitado ? "default" : "crosshair" }}
        onPointerDown={bajar} onPointerMove={mover} onPointerUp={subir} onPointerLeave={subir} onPointerCancel={subir} />
      {!deshabilitado && (
        <>
          <div style={{ fontSize: 12.5, color: hayTrazo ? "#b26a00" : "#999", margin: "6px 0", fontWeight: hayTrazo ? 700 : 400 }}>
            {hayTrazo ? "Toca «Guardar firma» para que quede fija." : "Firma aquí con el dedo"}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={borrar} disabled={!hayTrazo} style={{ ...boton("#fff", "#b00020", "#b00020"), opacity: hayTrazo ? 1 : 0.4 }}>Borrar</button>
            <button type="button" onClick={guardar} disabled={!hayTrazo} style={{ ...boton("#1f8b4c", "#fff", "#1f8b4c"), opacity: hayTrazo ? 1 : 0.4 }}>Guardar firma</button>
          </div>
        </>
      )}
    </div>
  );
}

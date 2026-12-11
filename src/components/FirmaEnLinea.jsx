import { useEffect, useRef, useState } from "react";

// Recuadro para firmar con el dedo (o el mouse). valor: "data:image/png;base64,..." o "".
// onCambio(dataUrl) al terminar cada trazo; onCambio("") al borrar.
export default function FirmaEnLinea({ valor, onCambio, deshabilitado = false, alto = 150 }) {
  const lienzo = useRef(null);
  const dibujando = useRef(false);
  const ultimo = useRef(null);
  const [rehaciendo, setRehaciendo] = useState(!valor);

  useEffect(() => {
    if (!rehaciendo) return;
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
  }, [rehaciendo, alto]);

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
  };
  const subir = () => {
    if (!dibujando.current) return;
    dibujando.current = false;
    onCambio(lienzo.current.toDataURL("image/png"));
  };
  const borrar = () => {
    const c = lienzo.current;
    if (c) c.getContext("2d").clearRect(0, 0, c.width, c.height);
    onCambio("");
  };

  const marco = { width: "100%", height: alto, border: "2px dashed #c8c8c8", background: "#fafafa", boxSizing: "border-box", display: "block" };
  if (!rehaciendo && valor) {
    return (
      <div>
        <img src={valor} alt="Firma" style={{ ...marco, objectFit: "contain", background: "#fff", borderStyle: "solid" }} />
        {!deshabilitado && (
          <button type="button" onClick={() => { setRehaciendo(true); onCambio(""); }} style={{ marginTop: 6, border: "none", background: "none", color: "#1565c0", fontWeight: 700, cursor: "pointer", padding: 0, fontSize: 13.5 }}>
            Firmar de nuevo
          </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <canvas ref={lienzo} style={{ ...marco, touchAction: "none", cursor: deshabilitado ? "default" : "crosshair" }}
        onPointerDown={bajar} onPointerMove={mover} onPointerUp={subir} onPointerLeave={subir} onPointerCancel={subir} />
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 12.5, color: "#999" }}>
        <span>Firma aquí con el dedo</span>
        {!deshabilitado && <button type="button" onClick={borrar} style={{ border: "none", background: "none", color: "#b00020", fontWeight: 700, cursor: "pointer", padding: 0, fontSize: 13.5 }}>Borrar</button>}
      </div>
    </div>
  );
}

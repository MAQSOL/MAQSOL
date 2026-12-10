import { WIDGETS, COLORES_WIDGET } from "../utils/tablero";

// Controles de los widgets del Panel Ejecutivo en modo "Editar tablero"

const boton = { border: "2px solid #111", background: "#fff", color: "#111", borderRadius: 0, padding: "5px 10px", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit", lineHeight: 1.2 };

// Barra arriba de cada widget: mover, color y quitar
export function BarraWidget({ widget, primero, ultimo, onMover, onColor, onQuitar }) {
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "-10px -12px 16px", padding: "8px 10px", background: "#f6f6f6", border: "1px dashed #bbb" }}>
      <button type="button" style={{ ...boton, opacity: primero ? 0.35 : 1 }} disabled={primero} onClick={() => onMover(-1)} title="Mover antes">◀</button>
      <button type="button" style={{ ...boton, opacity: ultimo ? 0.35 : 1 }} disabled={ultimo} onClick={() => onMover(1)} title="Mover después">▶</button>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", flex: 1, justifyContent: "center" }}>
        {COLORES_WIDGET.map((c) => {
          const activo = widget.color === c.valor;
          return (
            <button key={c.valor || "sistema"} type="button" onClick={() => onColor(c.valor)} title={c.nombre} aria-label={"Color " + c.nombre}
              style={{
                width: 22, height: 22, padding: 0, cursor: "pointer", borderRadius: "50%",
                background: c.valor || "conic-gradient(var(--acento-sistema, #8F1D2C) 0 50%, #fff 50% 100%)",
                border: activo ? "3px solid #111" : "2px solid #fff", boxShadow: activo ? "0 0 0 1px #fff inset" : "0 0 0 1px #bbb"
              }} />
          );
        })}
      </div>
      <button type="button" style={{ ...boton, color: "#b00020", borderColor: "#b00020" }} onClick={onQuitar} title="Quitar este widget del tablero">✕ Quitar</button>
    </div>
  );
}

// Cuadro para agregar los widgets que no están en el tablero
export function AgregarWidget({ faltantes, onAgregar }) {
  if (!faltantes.length) return null;
  return (
    <div className="panel panel-agregar" style={{ cursor: "default", borderStyle: "dashed", borderLeftStyle: "solid", background: "#fafafa" }}>
      <h3 className="no-counter">+ Agregar widget</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {faltantes.map((tipo) => (
          <button key={tipo} type="button" onClick={() => onAgregar(tipo)}
            style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", width: "100%", padding: "10px 12px", border: "2px solid #111", background: "#fff", cursor: "pointer", borderRadius: 0, fontFamily: "inherit" }}>
            <span style={{ fontSize: 20, fontWeight: 900, color: "var(--acento)", lineHeight: 1 }}>+</span>
            <span>
              <span style={{ display: "block", fontWeight: 800, fontSize: 14 }}>{WIDGETS[tipo].nombre}</span>
              <span style={{ display: "block", fontSize: 12, color: "#777", marginTop: 2 }}>{WIDGETS[tipo].descripcion}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

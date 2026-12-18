// Ventana con todos los colaboradores, divididos por puesto (se abre desde el botón "Colaboradores" en Asistencias).
import { useMemo, useState } from "react";

const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// "operador", "Operador " y "OPERADOR" son el mismo puesto
const clavePuesto = (p) => sinAcentos(p) || "~";
const bonito = (p) => { const t = String(p || "").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Sin puesto"; };

export default function ListaColaboradores({ colaboradores = [], onCerrar }) {
  const [buscar, setBuscar] = useState("");
  const [verBajas, setVerBajas] = useState(false);

  const { grupos, activos, bajas } = useMemo(() => {
    const b = sinAcentos(buscar);
    const coincide = (c) => !b || sinAcentos(`${c.nombre} ${c.puesto} ${c.usuarioQR || ""}`).includes(b);
    const lista = colaboradores.filter(coincide);
    const activos = lista.filter((c) => !c.baja);
    const bajas = lista.filter((c) => c.baja).sort((x, y) => String(x.nombre).localeCompare(String(y.nombre)));
    const mapa = new Map();
    for (const c of activos) {
      const k = clavePuesto(c.puesto);
      if (!mapa.has(k)) mapa.set(k, { nombre: bonito(c.puesto), gente: [] });
      mapa.get(k).gente.push(c);
    }
    const grupos = [...mapa.entries()]
      .sort(([a], [b2]) => a.localeCompare(b2))
      .map(([, g]) => ({ ...g, gente: g.gente.sort((x, y) => String(x.nombre).localeCompare(String(y.nombre))) }));
    return { grupos, activos, bajas };
  }, [colaboradores, buscar]);

  const total = colaboradores.filter((c) => !c.baja).length;

  const fila = (c) => (
    <li key={c.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 12px", borderTop: "1px solid #eee", flexWrap: "wrap" }}>
      <span style={{ fontWeight: 600, flex: "1 1 200px", textDecoration: c.baja ? "line-through" : "none", color: c.baja ? "#999" : "#111" }}>{c.nombre}</span>
      {c.baja && <span style={{ fontSize: 12, color: "#999" }}>{bonito(c.puesto)}</span>}
      {c.esOperador && (
        <span title="Entra al QR del equipo con este usuario" style={{ fontSize: 11, fontWeight: 800, border: "1.5px solid #111", padding: "1px 7px", background: "#fff7d6" }}>
          QR · {c.usuarioQR || "sin usuario"}
        </span>
      )}
      {c.telefonoWA && <span style={{ fontSize: 12, color: "#555" }}>📱 {c.telefonoWA}</span>}
    </li>
  );

  return (
    <div
      onClick={onCerrar}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
    >
      <div
        role="dialog"
        aria-label="Colaboradores"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape") onCerrar(); }}
        style={{ background: "#fff", border: "2px solid #111", boxShadow: "6px 6px 0 #111", padding: "26px 28px", width: "100%", maxWidth: "720px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>Colaboradores <span style={{ color: "#888", fontWeight: 600 }}>· {total} activo{total === 1 ? "" : "s"}</span></h3>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>✕</button>
        </div>
        <input
          autoFocus
          placeholder="Buscar por nombre, puesto o usuario…"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          style={{ width: "100%", padding: "10px 12px", border: "2px solid #111", borderRadius: 0, fontSize: 14, marginBottom: 14, boxSizing: "border-box" }}
        />

        <div style={{ overflowY: "auto", flex: 1, paddingRight: 4 }}>
          {!activos.length && !bajas.length && <p style={{ color: "#999", textAlign: "center", padding: "30px 0" }}>No hay colaboradores{buscar ? " con esa búsqueda" : ""}.</p>}

          {grupos.map((g) => (
            <section key={g.nombre} style={{ border: "2px solid #111", marginBottom: 12 }}>
              <h4 style={{ margin: 0, padding: "8px 12px", background: "#111", color: "#fff", display: "flex", justifyContent: "space-between", fontSize: 14, letterSpacing: ".02em" }}>
                <span>{g.nombre}</span>
                <span style={{ opacity: .75 }}>{g.gente.length}</span>
              </h4>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{g.gente.map(fila)}</ul>
            </section>
          ))}

          {bajas.length > 0 && (
            <section style={{ border: "2px dashed #bbb", marginTop: 6 }}>
              <button
                type="button"
                onClick={() => setVerBajas((v) => !v)}
                style={{ width: "100%", textAlign: "left", padding: "8px 12px", background: "#f5f5f5", border: "none", cursor: "pointer", fontWeight: 700, color: "#666", display: "flex", justifyContent: "space-between" }}
              >
                <span>{verBajas ? "▾" : "▸"} Dados de baja</span>
                <span>{bajas.length}</span>
              </button>
              {verBajas && <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{bajas.map(fila)}</ul>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

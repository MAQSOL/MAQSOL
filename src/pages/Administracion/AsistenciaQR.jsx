import { useState } from "react";
import { DIAS } from "../../utils/semanas";
import { tieneQR, pendienteQR, puedeEntrarQR } from "../../utils/operadoresQR";

/*
 * Asistencia por QR dentro de la pestaña Semanal.
 * Los operadores marcan (y corrigen su día de hoy) desde el QR del equipo; eso cae en la tabla
 * asistencias_qr. Aquí la oficina lo ve en la misma celda del día y solo da "Confirmar":
 * se pasa a la asistencia (Asistió + entrada y salida) y el día queda marcado como confirmado.
 * Si el operador marca o corrige después, el día vuelve a quedar pendiente.
 */

const VERDE = "#2e7d32";
const AZUL = "#1565c0";
const AMARILLO = "#ffc107";


// "Usuario: darwin | NIP: 2018" debajo del nombre (clic = cambiar usuario)
export function EtiquetaUsuarioQR({ c, nipPropio, nipGeneral, onClick }) {
  const tiene = puedeEntrarQR(c);
  return (
    <button onClick={onClick} title={tiene ? "Usuario y NIP para el QR del equipo (clic para cambiar el usuario)" : "Darle usuario para marcar asistencia con el QR del equipo"}
      style={{ marginTop: 6, background: tiene ? "#e8f5e9" : "#f1f1f1", border: "1px solid " + (tiene ? "#9fd3ad" : "#e0e0e0"), color: tiene ? VERDE : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer", borderRadius: 0, padding: "4px 10px" }}>
      {tiene
        ? <>Usuario: {c.usuarioQR.trim().toLowerCase()}<span style={{ color: "#9fd3ad", margin: "0 7px" }}>|</span>NIP: {nipPropio ? "propio" : nipGeneral}</>
        : "+ Usuario QR"}
    </button>
  );
}

// Lo que marcó por QR, dentro de la celda del día
export function CeldaQR({ r, onAbrir, onConfirmar }) {
  if (!tieneQR(r)) return null;
  if (!pendienteQR(r)) {
    return (
      <button onClick={onAbrir} title="Marcó por QR · ya confirmado"
        style={{ display: "block", margin: "4px auto 0", border: "none", background: "transparent", cursor: "pointer", fontSize: 10, fontWeight: 800, color: VERDE, letterSpacing: 0.3, padding: 0 }}>
        QR ✓ {r.entrada || "—"}–{r.salida || "—"}
      </button>
    );
  }
  return (
    <div style={{ marginTop: 6, background: "#fff8e1", border: `1px solid ${AMARILLO}`, padding: "4px 4px 5px" }}>
      <button onClick={onAbrir} title="Ver lo que marcó por QR"
        style={{ display: "block", width: "100%", border: "none", background: "transparent", cursor: "pointer", padding: 0, fontSize: 11, fontWeight: 800, color: "#6b5200", lineHeight: 1.3 }}>
        QR {r.entrada || "—"}–{r.salida || "sin salida"}
        {r.corregidoPorOperador && <span style={{ display: "block", fontSize: 9.5, color: "#b26a00" }}>corrigió</span>}
      </button>
      <button onClick={onConfirmar} title="Está bien: pasarlo a la asistencia"
        style={{ marginTop: 4, width: "100%", border: "none", background: VERDE, color: "#fff", cursor: "pointer", padding: "4px 0", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>
        ✓ Confirmar
      </button>
    </div>
  );
}

// Aviso arriba de la tabla con los días por confirmar
export function AvisoPendientesQR({ pendientes, nipGeneral, onConfirmarTodos }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: pendientes ? "#fff8e1" : "#e8f1fb", borderLeft: `5px solid ${pendientes ? AMARILLO : AZUL}`, padding: "10px 16px", marginBottom: 16, fontSize: 13.5, textAlign: "left" }}>
      <span style={{ color: "#333" }}>
        {pendientes
          ? <><b>{pendientes} día{pendientes === 1 ? "" : "s"} marcado{pendientes === 1 ? "" : "s"} por QR</b> {pendientes === 1 ? "espera" : "esperan"} que {pendientes === 1 ? "lo confirmes" : "los confirmes"} (recuadro amarillo en la celda).</>
          : <>Los operadores marcan su entrada y salida con el QR del equipo (su usuario y el NIP <b>{nipGeneral}</b>). Aparece aquí en amarillo para que lo confirmes.</>}
      </span>
      {pendientes > 0 && (
        <button className="btn-sys" onClick={onConfirmarTodos}
          style={{ background: VERDE, color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "9px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "'Montserrat',sans-serif" }}>
          ✓ Confirmar todos ({pendientes})
        </button>
      )}
    </div>
  );
}

const textoMarca = (mk) => {
  if (mk.tipo === "correccion") {
    const a = mk.antes || {};
    return <><b>Corrigió a las {mk.hora}</b> · entrada {mk.entrada || "—"}, salida {mk.salida || "—"} <span style={{ color: "#888" }}>(antes {a.entrada || "—"} a {a.salida || "—"})</span></>;
  }
  return <><b>{mk.tipo === "entrada" ? "Entrada" : "Salida"} {mk.hora}</b> · {mk.equipo}{mk.horometro ? " · horómetro " + mk.horometro : ""}</>;
};

// Detalle de un día marcado por QR: ver marcas, ajustar la hora y confirmar
export default function DetalleQR({ c, i, fecha, r, manual, onConfirmar, onBorrar, onCerrar }) {
  const [edicion, setEdicion] = useState({ entrada: r.entrada || "", salida: r.salida || "" });
  const btn = (fondo, color = "#fff") => ({ background: fondo, color, border: "2px solid #111", borderRadius: 0, padding: "10px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "'Montserrat',sans-serif" });
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16 }} onClick={onCerrar}>
      <div style={{ background: "#fff", width: "100%", maxWidth: 540, padding: 26, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 2px", textAlign: "left" }}>{c.nombre}</h3>
        <p style={{ color: "#888", margin: "0 0 16px", fontSize: 14 }}>
          {DIAS[i]} {fecha} · marcado por QR · {r.confirmado ? <b style={{ color: VERDE }}>confirmado</b> : <b style={{ color: "#b26a00" }}>por confirmar</b>}
        </p>

        <div style={{ background: "#e8f1fb", borderLeft: `4px solid ${AZUL}`, padding: "10px 14px", marginBottom: 16, fontSize: 13, lineHeight: 1.6 }}>
          {(r.marcas || []).length ? r.marcas.map((mk, k) => <div key={k}>{textoMarca(mk)}</div>) : <span style={{ color: "#777" }}>Sin marcas guardadas.</span>}
          {r.editadoEnOficina && <div style={{ color: "#8a6d00", fontWeight: 700, marginTop: 4 }}>Horas ajustadas en oficina.</div>}
        </div>

        <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
          {[["entrada", "Entrada"], ["salida", "Salida"]].map(([k, t]) => (
            <label key={k} style={{ flex: 1, fontSize: 13, fontWeight: 700, color: "#777" }}>{t}
              <input type="time" value={edicion[k]} onChange={(e) => setEdicion({ ...edicion, [k]: e.target.value })}
                style={{ width: "100%", padding: "11px 12px", border: "2px solid #222", borderRadius: 0, fontSize: 14, boxSizing: "border-box", marginTop: 6 }} />
            </label>
          ))}
        </div>

        <div style={{ fontSize: 12.5, color: "#666", marginBottom: 16 }}>
          En la asistencia este día: <b>{manual.estado === "A" ? "Asistió" : manual.estado === "F" ? "Falta" : "sin marcar"}</b>
          {(manual.entrada || manual.salida) ? ` · ${manual.entrada || "—"} a ${manual.salida || "—"}` : ""}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
          <button style={btn("#fff", "#b00020")} onClick={onBorrar}>Borrar lo del QR</button>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn("#eee", "#111")} onClick={onCerrar}>Cerrar</button>
            <button style={btn(VERDE)} onClick={() => onConfirmar(edicion)}>✓ Confirmar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

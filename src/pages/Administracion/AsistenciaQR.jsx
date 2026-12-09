import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { DIAS, DIA_DESCANSO, numeroDeSemana, formatoCorto, aMinutos, minutosATexto } from "../../utils/semanas";

/*
 * Pestaña "Por QR" de Asistencias: lo que los operadores marcan escaneando el QR del equipo
 * (tabla asistencias_qr, aparte de la asistencia manual). Desde aquí la oficina:
 *  - ve la semana de cada operador (entrada, salida, desde qué equipo, horómetro),
 *  - corrige o borra un día,
 *  - pasa un día o la semana completa a la asistencia manual (pestaña Semanal),
 *  - ve el usuario y el NIP con los que cada operador entra en el QR.
 */

const VINO = "var(--acento)";
const VERDE = "#2e7d32";
const AZUL = "#1565c0";

const minutosDia = (r) => {
  const a = aMinutos(r?.entrada), b = aMinutos(r?.salida);
  return a !== null && b !== null && b > a ? b - a : 0;
};

export default function AsistenciaQR({
  colaboradores, semanaQR, lunes, fechasSemana, cambiarSemana, irAHoy,
  nipGeneral, onEditarColaborador, onGuardarQR, onPasarAManual, diaManual
}) {
  const [detalle, setDetalle] = useState(null); // { c, i }
  const [edicion, setEdicion] = useState({ entrada: "", salida: "" });
  // operadores con NIP propio (va cifrado: solo se sabe que lo tienen, no cuál es)
  const [conNipPropio, setConNipPropio] = useState([]);
  useEffect(() => {
    let vivo = true;
    supabase.rpc("colaboradores_con_nip").then(({ data, error }) => { if (vivo && !error && Array.isArray(data)) setConNipPropio(data); });
    return () => { vivo = false; };
  }, []);

  const activos = colaboradores.filter((c) => !c.baja);
  const conMarcas = (id) => DIAS.some((_, i) => semanaQR?.[id]?.[i]);
  const puedeEntrar = (c) => c.esOperador === true && !!(c.usuarioQR || "").trim();
  const filas = activos.filter((c) => puedeEntrar(c) || conMarcas(c.id));
  // operadores (por puesto o marcados) que todavía no tienen usuario para el QR
  const sinUsuario = activos.filter((c) => !puedeEntrar(c) && !conMarcas(c.id) && (c.esOperador === true || /operador/i.test(c.puesto || "")));
  const reg = (id, i) => semanaQR?.[id]?.[i] || null;

  // todos los días de la semana con entrada o salida del QR
  const diasConQR = [];
  filas.forEach((c) => DIAS.forEach((_, i) => {
    const r = reg(c.id, i);
    if (r && (r.entrada || r.salida)) diasConQR.push({ id: c.id, i, r });
  }));

  const abrir = (c, i) => {
    const r = reg(c.id, i) || {};
    setEdicion({ entrada: r.entrada || "", salida: r.salida || "" });
    setDetalle({ c, i });
  };

  const guardarEdicion = () => {
    const { c, i } = detalle;
    onGuardarQR((sem) => {
      sem[c.id] = sem[c.id] || {};
      sem[c.id][i] = { ...(sem[c.id][i] || {}), entrada: edicion.entrada, salida: edicion.salida, editadoEnOficina: true };
      return sem;
    });
    setDetalle(null);
  };

  const borrarDia = () => {
    const { c, i } = detalle;
    if (!window.confirm(`¿Borrar el registro por QR de ${c.nombre} del ${DIAS[i].toLowerCase()}? La asistencia manual no se toca.`)) return;
    onGuardarQR((sem) => {
      if (sem[c.id]) delete sem[c.id][i];
      return sem;
    });
    setDetalle(null);
  };

  const pasarSemana = () => {
    if (!diasConQR.length) return alert("Esta semana no hay registros por QR.");
    const pisan = diasConQR.filter(({ id, i }) => {
      const m = diaManual(id, i);
      return m.estado || m.entrada || m.salida;
    }).length;
    const msg = `Se pasarán ${diasConQR.length} día(s) a la asistencia manual como "Asistió" con su entrada y salida del QR.` +
      (pisan ? `\n\n${pisan} de esos días ya tienen algo en la manual: se les cambia la hora de entrada/salida (las observaciones se quedan).` : "") +
      "\n\n¿Continuar?";
    if (!window.confirm(msg)) return;
    onPasarAManual(diasConQR);
  };

  const th = { padding: "12px 8px", textAlign: "center", background: AZUL, color: "#fff", fontWeight: 700, fontSize: 13, letterSpacing: 0.5 };
  const td = { borderBottom: "1px solid #eee", padding: "12px 8px", textAlign: "center", verticalAlign: "middle" };
  const flecha = { background: VINO, color: "#fff", border: "none", borderRadius: 0, width: 42, height: 42, cursor: "pointer", fontSize: 17 };
  const btn = (fondo, color = "#fff") => ({ background: fondo, color, border: "2px solid #111", borderRadius: 0, padding: "10px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "'Montserrat',sans-serif" });

  return (
    <>
      <div className="panel">
        <div style={{ background: "#e8f1fb", borderLeft: `5px solid ${AZUL}`, padding: "12px 16px", marginBottom: 18, fontSize: 13.5, color: "#1d3a5c", textAlign: "left" }}>
          <b>Asistencia por QR:</b> aquí cae lo que los operadores marcan escaneando el QR del equipo con su <b>usuario</b> y el NIP general <b>{nipGeneral}</b>. Va
          <b> aparte</b> de la asistencia manual (pestaña Semanal); cuando la revises, pásala a la manual con un clic.
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, flexWrap: "wrap", marginBottom: 18 }}>
          <button style={flecha} onClick={() => cambiarSemana(-1)}>←</button>
          <div style={{ textAlign: "center", minWidth: 210 }}>
            <h3 className="no-counter" style={{ margin: 0, color: AZUL, fontSize: 26, textAlign: "center" }}>
              Semana {numeroDeSemana(lunes)} · {lunes.getFullYear()}
            </h3>
            <small style={{ color: "#888" }}>Del {formatoCorto(fechasSemana[0])} al {formatoCorto(fechasSemana[6])}</small>
          </div>
          <button style={flecha} onClick={() => cambiarSemana(1)}>→</button>
          <button onClick={irAHoy} style={{ ...btn("#fff", "#111"), padding: "8px 14px" }}>Hoy</button>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button className="btn-sys" style={btn(VERDE)} onClick={pasarSemana} title="Copia las entradas y salidas del QR de esta semana a la asistencia manual">
            Pasar semana a la manual ({diasConQR.length})
          </button>
        </div>

        <div style={{ overflowX: "auto", border: "2px solid #111" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left", paddingLeft: 18, minWidth: 200 }}>OPERADOR</th>
                {DIAS.map((d, i) => (
                  <th key={d} style={{ ...th, background: i === DIA_DESCANSO ? "#2b2b2b" : AZUL }}>
                    {d.slice(0, 3).toUpperCase()}<br /><small style={{ fontWeight: 400, opacity: 0.8 }}>{formatoCorto(fechasSemana[i])}</small>
                  </th>
                ))}
                <th style={{ ...th, background: "#2b2b2b", minWidth: 110 }}>SEMANA</th>
              </tr>
            </thead>
            <tbody>
              {filas.length === 0 ? (
                <tr><td colSpan={9} style={{ ...td, color: "#999", padding: 34 }}>
                  Ningún operador tiene usuario todavía. Dale de alta como operador (o edítalo) para que pueda marcar desde el QR.
                </td></tr>
              ) : filas.map((c) => {
                const dias = DIAS.map((_, i) => reg(c.id, i)).filter((r) => r && (r.entrada || r.salida));
                const total = dias.reduce((s, r) => s + minutosDia(r), 0);
                return (
                  <tr key={c.id}>
                    <td style={{ ...td, textAlign: "left", paddingLeft: 18 }}>
                      <strong style={{ fontSize: 14 }}>{c.nombre}</strong><br />
                      <small style={{ color: "#999" }}>{c.puesto}</small><br />
                      <button onClick={() => onEditarColaborador(c)} title="Usuario y NIP para el QR del equipo (clic para cambiar el usuario)" style={{ marginTop: 6, background: puedeEntrar(c) ? "#e8f5e9" : "#f1f1f1", border: "1px solid " + (puedeEntrar(c) ? "#9fd3ad" : "#e0e0e0"), color: puedeEntrar(c) ? VERDE : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer", borderRadius: 0, padding: "4px 10px" }}>
                        {puedeEntrar(c) ? <>Usuario: {c.usuarioQR.trim().toLowerCase()}<span style={{ color: "#9fd3ad", margin: "0 7px" }}>|</span>NIP: {conNipPropio.includes(c.id) ? "propio" : nipGeneral}</> : "+ Darle usuario"}
                      </button>
                    </td>
                    {DIAS.map((_, i) => {
                      const r = reg(c.id, i);
                      const tiene = r && (r.entrada || r.salida);
                      const completo = r && r.entrada && r.salida;
                      return (
                        <td key={i} style={{ ...td, background: i === DIA_DESCANSO ? "#f7f7f7" : "transparent" }}>
                          {tiene ? (
                            <button onClick={() => abrir(c, i)} title="Ver detalle, corregir o pasar a la manual"
                              style={{ border: "none", cursor: "pointer", padding: "7px 8px", minWidth: 74, fontFamily: "inherit", background: completo ? "#e8f5e9" : "#fff6d8", color: completo ? "#1b5e20" : "#8a6d00", fontWeight: 800, fontSize: 13, lineHeight: 1.35 }}>
                              {r.entrada || "—"}<br />{r.salida || "sin salida"}
                            </button>
                          ) : <span style={{ color: "#ccc" }}>—</span>}
                        </td>
                      );
                    })}
                    <td style={td}>
                      <span style={{ fontWeight: 800 }}>{dias.length} día{dias.length === 1 ? "" : "s"}</span><br />
                      <small style={{ color: "#777" }}>{total ? minutosATexto(total) : "—"}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {sinUsuario.length > 0 && (
          <div style={{ marginTop: 18, textAlign: "left" }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#888", letterSpacing: 0.5, marginBottom: 8 }}>OPERADORES SIN USUARIO (NO PUEDEN MARCAR DESDE EL QR)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {sinUsuario.map((c) => (
                <button key={c.id} onClick={() => onEditarColaborador(c)} style={{ background: "#f1f1f1", border: "1px solid #e0e0e0", color: "#444", fontSize: 12.5, fontWeight: 700, cursor: "pointer", borderRadius: 0, padding: "6px 12px" }}>
                  + Usuario · {c.nombre}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {detalle && (() => {
        const { c, i } = detalle;
        const r = reg(c.id, i) || {};
        const m = diaManual(c.id, i);
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }} onClick={() => setDetalle(null)}>
            <div style={{ background: "#fff", width: "100%", maxWidth: 520, padding: 26, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: "0 0 2px", textAlign: "left" }}>{c.nombre}</h3>
              <p style={{ color: "#888", margin: "0 0 16px", fontSize: 14 }}>{DIAS[i]} {formatoCorto(fechasSemana[i])} · registrado por QR</p>

              <div style={{ background: "#e8f1fb", borderLeft: `4px solid ${AZUL}`, padding: "10px 14px", marginBottom: 16, fontSize: 13 }}>
                {(r.marcas || []).length ? r.marcas.map((mk, k) => (
                  <div key={k}><b>{mk.tipo === "entrada" ? "Entrada" : "Salida"} {mk.hora}</b> · {mk.equipo}{mk.horometro ? " · horómetro " + mk.horometro : ""}</div>
                )) : <span style={{ color: "#777" }}>Sin marcas guardadas.</span>}
                {r.editadoEnOficina && <div style={{ color: "#8a6d00", fontWeight: 700, marginTop: 4 }}>Horas corregidas en oficina.</div>}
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
                En la asistencia manual este día: <b>{m.estado === "A" ? "Asistió" : m.estado === "F" ? "Falta" : "sin marcar"}</b>
                {(m.entrada || m.salida) ? ` · ${m.entrada || "—"} a ${m.salida || "—"}` : ""}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
                <button style={btn("#fff", "#b00020")} onClick={borrarDia}>Borrar</button>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button style={btn(VERDE)} onClick={() => { onPasarAManual([{ id: c.id, i, r: { ...r, ...edicion } }]); setDetalle(null); }}>Pasar a la manual</button>
                  <button style={btn(AZUL)} onClick={guardarEdicion}>Guardar</button>
                  <button style={btn("#eee", "#111")} onClick={() => setDetalle(null)}>Cerrar</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabaseClient";
import { ReporteDelDia } from "./AsistenciaQR";
import { CAUSAS_FUERA, reporteOperacionPdf, descargarArchivo } from "../../utils/reporteOperacion";
import { IconoCandado } from "../../components/Icons";
import { pareceOperador } from "../../utils/operadoresQR";

/*
 * Apartado "Reportes de operador" en Asistencias: todos los Reportes de Operación que llenan
 * los operadores desde el QR, con su folio (001, 002…). Ver, PDF, y (solo administradores)
 * editar y borrar. supabase/reportes_operador.sql
 */

const VINO = "#8F1D2C";
const ROJO = "#c62828";

const aFecha = (ddmmyyyy) => { const [d, m, y] = (ddmmyyyy || "").split("/"); return y ? `${y}-${m}-${d}` : ""; };
const numFolio = (f) => parseInt(String(f || "").replace(/\D/g, ""), 10) || 0;

async function archivosDe(colaboradorId, rep) {
  const { data } = await supabase.from("reporte_qr_archivos").select("data")
    .eq("data->>colaborador", colaboradorId).eq("data->>fecha", aFecha(rep.fecha));
  return Object.fromEntries((data || []).map((x) => [x.data.tipo, x.data.contenido]));
}

// todos los reportes que hay en asistencias_qr: { semana: { colaborador: { día: registro } } }
function listaReportes(registrosQR) {
  const lista = [];
  for (const [semana, porColab] of Object.entries(registrosQR || {})) {
    for (const [colab, porDia] of Object.entries(porColab || {})) {
      for (const [dia, reg] of Object.entries(porDia || {})) {
        if (reg && typeof reg === "object" && reg.reporte && typeof reg.reporte === "object") {
          lista.push({ semana, colab, dia, reg, rep: reg.reporte });
        }
      }
    }
  }
  return lista.sort((a, b) => numFolio(b.rep.folio) - numFolio(a.rep.folio) || aFecha(b.rep.fecha).localeCompare(aFecha(a.rep.fecha)));
}

// "2026-S50" → 202650 (para ordenar) y "Semana 50 · 07/12 al 13/12"
const ordenSemana = (s) => { const m = /^(\d{4})-S(\d+)$/.exec(s || ""); return m ? Number(m[1]) * 100 + Number(m[2]) : 0; };
function nombreSemana(semana, fecha) {
  const num = (/-S(\d+)$/.exec(semana || "") || [])[1] || "?";
  const [d, m, a] = String(fecha || "").split("/").map(Number);
  if (!d || !m || !a) return "Semana " + num;
  const lunes = new Date(a, m - 1, d); lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  const domingo = new Date(lunes); domingo.setDate(lunes.getDate() + 6);
  const dm = (x) => String(x.getDate()).padStart(2, "0") + "/" + String(x.getMonth() + 1).padStart(2, "0");
  return `Semana ${num} · ${dm(lunes)} al ${dm(domingo)}`;
}
const sumaHoras = (items) => items.reduce((s, { rep }) => s + (parseFloat(rep.horasTrabajadas) || 0), 0);

const CAMPOS_EDITAR = [
  ["DATOS DE LA OBRA", [["cliente", "Cliente"], ["contacto", "Contacto"], ["obra", "Obra"], ["ubicacion", "Ubicación de la obra"]]],
  ["JORNADA", [["inicioTrabajos", "Hora de inicio", "time"], ["finJornada", "Hora final", "time"], ["comidaInicio", "Comida de", "time"], ["comidaFin", "Comida a", "time"], ["horasTrabajadas", "Horas trabajadas", "num"], ["tiempoExtra", "Tiempo extra (h)", "num"]]],
  ["HORÓMETRO", [["horometroInicial", "Horómetro inicial", "num"], ["horometroFinal", "Horómetro final", "num"]]]
];

function EditarReporte({ item, onCerrar, onGuardado }) {
  const [f, setF] = useState(() => ({ ...item.rep }));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setError(""); };
  // máquinas para escoger (por si el operador escaneó el QR de otro equipo)
  const [equipos, setEquipos] = useState([]);
  useEffect(() => {
    let vivo = true;
    supabase.from("equipos_internos").select("id, data").then(({ data }) => {
      if (!vivo) return;
      const nombre = (e) => [e.data?.tipo, e.data?.marca, e.data?.modelo].filter(Boolean).join(" ") + (e.data?.serie ? " · " + e.data.serie : "");
      setEquipos((data || []).filter((e) => e.data && !e.data.baja).map((e) => ({ id: e.id, nombre: nombre(e) })).sort((a, b) => a.nombre.localeCompare(b.nombre)));
    });
    return () => { vivo = false; };
  }, []);
  const campo = { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "1px solid #d8d8d8", fontSize: 14, fontFamily: "inherit", background: "#fff" };
  const etq = { fontSize: 10.5, fontWeight: 800, color: "#888", letterSpacing: 0.4, display: "block" };
  const barra = (t) => <div style={{ background: "#e4e4e4", fontWeight: 900, fontSize: 11.5, letterSpacing: 1, textAlign: "center", padding: "6px", margin: "16px 0 10px" }}>{t}</div>;
  const area = (k, t, max) => (
    <label style={{ ...etq, marginTop: 8 }}>{t}
      <textarea style={{ ...campo, minHeight: 60, resize: "vertical", marginTop: 3 }} maxLength={max} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} />
    </label>
  );
  const sino = (k, t) => (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 13.5, cursor: "pointer" }}>
      <input type="checkbox" checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} /> {t}
    </label>
  );

  async function guardar() {
    setEnviando(true);
    const { data, error: e } = await supabase.rpc("editar_reporte_operacion", { p_semana: item.semana, p_colaborador: item.colab, p_dia: item.dia, p_cambios: f });
    setEnviando(false);
    if (e) return setError(e.code === "PGRST202" ? "Falta correr reportes_operador.sql en Supabase." : "No se pudo guardar. Intenta de nuevo.");
    if (!data.ok) return setError(data.error);
    onGuardado(data.reporte);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16 }} onClick={onCerrar}>
      <div style={{ background: "#fff", width: "100%", maxWidth: 640, maxHeight: "92vh", overflowY: "auto", boxSizing: "border-box", padding: 24, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: 0, textAlign: "left" }}>Editar reporte {item.rep.folio}</h3>
        <p style={{ color: "#888", margin: "2px 0 0", fontSize: 13.5 }}>{item.rep.operador} · {item.rep.fecha} · {item.rep.equipo}</p>

        {barra("MÁQUINA")}
        <label style={etq}>EQUIPO EN EL QUE TRABAJÓ
          <select style={{ ...campo, marginTop: 3 }} value={f.equipoId || ""} onChange={(e) => set("equipoId", e.target.value)}>
            {!equipos.some((e) => e.id === f.equipoId) && <option value={f.equipoId || ""}>{item.rep.equipo || "—"}</option>}
            {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
        </label>
        {f.equipoId !== item.rep.equipoId && <div style={{ fontSize: 12.5, color: "#1565c0", marginTop: 6, fontWeight: 700 }}>Se cambia la máquina del reporte{item.rep.diesel ? " y su carga de diésel" : ""}.</div>}

        {CAMPOS_EDITAR.map(([titulo, campos]) => (
          <div key={titulo}>
            {barra(titulo)}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
              {campos.map(([k, t, tipo]) => (
                <label key={k} style={etq}>{t}
                  <input style={{ ...campo, marginTop: 3 }} type={tipo === "time" ? "time" : "text"} inputMode={tipo === "num" ? "decimal" : undefined} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} />
                </label>
              ))}
            </div>
          </div>
        ))}

        {barra("FUERA DE SERVICIO")}
        {sino("fueraServicio", "El equipo estuvo fuera de servicio")}
        {f.fueraServicio && (
          <div style={{ display: "grid", gridTemplateColumns: "110px 170px 1fr", gap: 10, marginTop: 8 }}>
            <label style={etq}>HORAS<input style={{ ...campo, marginTop: 3 }} inputMode="decimal" value={f.horasFuera || ""} onChange={(e) => set("horasFuera", e.target.value)} /></label>
            <label style={etq}>CAUSA
              <select style={{ ...campo, marginTop: 3 }} value={f.causaFuera || ""} onChange={(e) => set("causaFuera", e.target.value)}>
                <option value="">—</option>
                {Object.entries(CAUSAS_FUERA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </label>
            <label style={etq}>¿QUÉ PASÓ?<input style={{ ...campo, marginTop: 3 }} value={f.motivoFuera || ""} maxLength={300} onChange={(e) => set("motivoFuera", e.target.value)} /></label>
          </div>
        )}

        {barra("SERVICIO MECÁNICO EN CAMPO")}
        {sino("servicioMecanico", "Hubo servicio mecánico")}
        {f.servicioMecanico && (<>{area("fallaReportada", "FALLA REPORTADA", 600)}{area("solucion", "SOLUCIÓN ADAPTADA", 600)}
          <label style={{ ...etq, marginTop: 8 }}>¿QUIÉN LO HIZO?<input style={{ ...campo, marginTop: 3 }} maxLength={120} value={f.realizoServicio || ""} onChange={(e) => set("realizoServicio", e.target.value)} /></label></>)}

        {barra("CARGA DE COMBUSTIBLE")}
        <div style={{ fontSize: 13, color: "#555" }}>
          {item.rep.diesel ? `${item.rep.litros} L · cargó ${item.rep.cargoDiesel}` : "Sin carga"}
          <span style={{ color: "#999" }}> · el diésel se corrige en Cargas de Diésel</span>
        </div>

        {barra("LO DEMÁS")}
        {area("refacciones", "REFACCIONES Y MATERIALES", 1000)}
        {area("trabajos", "TRABAJOS REALIZADOS", 1500)}
        {area("observaciones", "OBSERVACIONES", 1500)}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
          <label style={etq}>SUPERVISOR DE OBRA<input style={{ ...campo, marginTop: 3 }} maxLength={120} value={f.encargado || ""} onChange={(e) => set("encargado", e.target.value)} /></label>
          <label style={etq}>CLIENTE (QUIEN FIRMA)<input style={{ ...campo, marginTop: 3 }} maxLength={120} value={f.nombreCliente || ""} onChange={(e) => set("nombreCliente", e.target.value)} /></label>
        </div>

        {error && <div style={{ marginTop: 14, padding: "10px 12px", background: "#fdecec", borderLeft: `4px solid ${ROJO}`, color: "#a32020", fontWeight: 700, fontSize: 13.5 }}>{error}</div>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 18 }}>
          <button onClick={onCerrar} style={{ background: "#fff", border: "2px solid #111", padding: "10px 16px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>Cancelar</button>
          <button onClick={guardar} disabled={enviando} style={{ background: "#111", color: "#fff", border: "2px solid #111", padding: "10px 16px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit", opacity: enviando ? 0.6 : 1 }}>{enviando ? "Guardando…" : "Guardar cambios"}</button>
        </div>
      </div>
    </div>
  );
}

const nombreEquipo = (e) => [e.data?.tipo, e.data?.marca, e.data?.modelo].filter(Boolean).join(" ") + (e.data?.serie ? " · " + e.data.serie : "");
const tel10 = (t) => String(t || "").replace(/\D/g, "").slice(-10);
const telBonito = (t) => { const d = tel10(t); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : ""; };
const CAMPOS_ASIGNACION = [["cliente", "Cliente", 120], ["contacto", "Contacto", 120], ["obra", "Obra", 150], ["ubicacion", "Ubicación de la obra", 200], ["supervisor", "Supervisor de la obra", 120]];

// La oficina le asigna a cada operador su obra y su máquina; su reporte sale con esos datos.
function AsignacionesOperadores({ esAdmin }) {
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState(null); // { operadores, equipos }
  const [editando, setEditando] = useState(null);
  const [f, setF] = useState({});
  const [inicial, setInicial] = useState({}); // cómo estaba al abrir "Cambiar": solo se guarda lo que se tocó
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const cargar = async () => {
    const [{ data: cols }, { data: eqs }] = await Promise.all([
      supabase.from("colaboradores").select("id, data"),
      supabase.from("equipos_internos").select("id, data")
    ]);
    setDatos({
      operadores: (cols || []).filter((c) => (c.data?.rol === "operador" || ((!c.data?.rol || c.data.rol === "operador") && (c.data?.esOperador === true || pareceOperador(c.data?.puesto) || c.data?.telefonoWA))) && !c.data?.baja).sort((a, b) => (a.data.nombre || "").localeCompare(b.data.nombre || "")),
      equipos: (eqs || []).filter((e) => e.data && !e.data.baja).map((e) => ({ id: e.id, nombre: nombreEquipo(e) })).sort((a, b) => a.nombre.localeCompare(b.nombre))
    });
  };
  // se vuelve a cargar cada vez que se abre, y mientras está abierto se entera de lo que cambie la ficha
  const abrir = () => { if (!abierto) cargar(); setAbierto((v) => !v); };
  useEffect(() => {
    if (!abierto) return;
    const canal = supabase.channel("asignaciones-operadores")
      .on("postgres_changes", { event: "*", schema: "public", table: "colaboradores" }, () => cargar())
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [abierto]);
  const equipoNombre = (id) => datos?.equipos.find((e) => e.id === id)?.nombre || "";

  async function guardar(quitar = false) {
    const tel = String(f.telefonoWA || "").replace(/\D/g, "");
    if (tel && tel10(tel).length !== 10) { setError("El WhatsApp debe tener 10 dígitos (ej. 998 123 4567)."); return; }
    const otro = tel && datos.operadores.find((c) => c.id !== editando.id && tel10(c.data.telefonoWA) === tel10(tel));
    if (otro) { setError(`Ese WhatsApp ya lo tiene ${otro.data.nombre}.`); return; }
    setEnviando(true); setError("");
    try {
      const { data: fila, error: e1 } = await supabase.from("colaboradores").select("data").eq("id", editando.id).maybeSingle();
      if (e1 || !fila) throw new Error();
      const data = { ...fila.data };
      if (tel) data.telefonoWA = tel10(tel); else delete data.telefonoWA;
      // sobre lo que hay HOY en la base (por si la ficha lo cambió mientras) se aplica solo lo que se tocó aquí
      const tocado = Object.keys(f).filter((k) => k !== "telefonoWA" && k !== "asignadoEn" && String(f[k] || "").trim() !== String(inicial[k] || "").trim());
      const actual = { ...(data.asignacionQR || {}) };
      for (const k of tocado) actual[k] = String(f[k] || "").trim();
      const limpio = Object.fromEntries(Object.entries(actual).filter(([k]) => k !== "asignadoEn").map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v));
      if (quitar || Object.keys(limpio).length === 0) delete data.asignacionQR;
      else data.asignacionQR = { ...limpio, asignadoEn: new Date().toLocaleString("es-MX") };
      const { error: e2 } = await supabase.from("colaboradores").upsert({ id: editando.id, data, updated_at: new Date().toISOString() });
      if (e2) throw e2;
      setDatos((d) => ({ ...d, operadores: d.operadores.map((c) => (c.id === editando.id ? { ...c, data } : c)) }));
      setEditando(null);
    } catch {
      setError("No se pudo guardar. Intenta de nuevo.");
    }
    setEnviando(false);
  }

  const campo = { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "1px solid #d8d8d8", fontSize: 14, fontFamily: "inherit", background: "#fff" };
  const etq = { fontSize: 10.5, fontWeight: 800, color: "#888", letterSpacing: 0.4, display: "block" };
  return (
    <div style={{ border: "1px solid #e3e3e3", marginBottom: 18 }}>
      <button onClick={abrir} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fafafa", border: "none", padding: "12px 14px", cursor: "pointer", fontFamily: "inherit", fontWeight: 800, fontSize: 14, textAlign: "left" }}>
        <span>Obra y máquina de cada operador <span style={{ fontWeight: 500, color: "#888", fontSize: 12.5 }}>· su reporte sale con estos datos</span></span>
        <span style={{ color: VINO }}>{abierto ? "▲" : "▼"}</span>
      </button>
      {abierto && (
        <div style={{ padding: "6px 14px 14px" }}>
          {!datos ? <div style={{ color: "#999", fontSize: 13, padding: 10 }}>Cargando…</div> : datos.operadores.length === 0 ? (
            <div style={{ color: "#999", fontSize: 13, padding: 10 }}>No hay operadores con usuario de QR.</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <tbody>
                {datos.operadores.map((c) => {
                  const a = c.data.asignacionQR;
                  return (
                    <tr key={c.id} style={{ borderBottom: "1px solid #eee" }}>
                      <td style={{ padding: "9px 6px", fontWeight: 800, whiteSpace: "nowrap" }}>{c.data.nombre}
                        <div style={{ fontWeight: 500, fontSize: 11.5, color: c.data.telefonoWA ? "#1b7f3b" : "#aaa" }}>{c.data.telefonoWA ? "WhatsApp " + telBonito(c.data.telefonoWA) : "Sin WhatsApp"}</div>
                      </td>
                      <td style={{ padding: "9px 6px" }}>{a?.equipoId ? equipoNombre(a.equipoId) || "Equipo ya no existe" : <span style={{ color: "#aaa" }}>La del QR que escanee</span>}</td>
                      <td style={{ padding: "9px 6px" }}>{a && (a.cliente || a.obra) ? [a.cliente, a.obra].filter(Boolean).join(" · ") : <span style={{ color: "#aaa" }}>Sin obra asignada</span>}</td>
                      <td style={{ padding: "9px 6px", textAlign: "right" }}>
                        {esAdmin ? (
                          <button onClick={() => { setEditando(c); setF({ equipoId: "", ...(a || {}), telefonoWA: telBonito(c.data.telefonoWA) }); setInicial({ equipoId: "", ...(a || {}) }); setError(""); }} style={{ background: "#fff", color: "#1565c0", border: "1.5px solid #1565c0", padding: "4px 10px", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
                            {a ? "Cambiar" : "Asignar"}
                          </button>
                        ) : <IconoCandado style={{ width: 13, height: 13, color: ROJO }} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {editando && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16 }} onClick={() => setEditando(null)}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 520, maxHeight: "92vh", overflowY: "auto", boxSizing: "border-box", padding: 24, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, textAlign: "left" }}>Obra y máquina de {editando.data.nombre}</h3>
            <p style={{ color: "#888", margin: "2px 0 14px", fontSize: 13 }}>Su Reporte de Operación sale con estos datos y él ya no los puede cambiar. Lo que dejes vacío lo llena él.</p>
            <label style={{ ...etq, marginBottom: 10 }}>WHATSAPP DEL OPERADOR (PARA EL BOT)
              <input style={{ ...campo, marginTop: 3 }} inputMode="tel" maxLength={20} placeholder="998 123 4567" value={f.telefonoWA || ""} onChange={(e) => setF((x) => ({ ...x, telefonoWA: e.target.value }))} />
              <span style={{ display: "block", fontWeight: 500, letterSpacing: 0, color: "#999", marginTop: 3 }}>Con este número el bot lo reconoce; marca su entrada, su salida y llena su reporte por WhatsApp. Necesita máquina asignada.</span>
            </label>
            <label style={etq}>MÁQUINA
              <select style={{ ...campo, marginTop: 3 }} value={f.equipoId || ""} onChange={(e) => setF((x) => ({ ...x, equipoId: e.target.value }))}>
                <option value="">La del QR que escanee</option>
                {datos.equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
              {CAMPOS_ASIGNACION.map(([k, t, max]) => (
                <label key={k} style={{ ...etq, gridColumn: k === "ubicacion" ? "1 / -1" : undefined }}>{t.toUpperCase()}
                  <input style={{ ...campo, marginTop: 3 }} maxLength={max} value={f[k] || ""} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
                </label>
              ))}
            </div>
            {error && <div style={{ marginTop: 12, color: "#a32020", fontWeight: 700, fontSize: 13.5 }}>{error}</div>}
            <div style={{ display: "flex", gap: 10, justifyContent: "space-between", marginTop: 18, flexWrap: "wrap" }}>
              {editando.data.asignacionQR ? (
                <button disabled={enviando} onClick={() => guardar(true)} style={{ background: "#fff", color: ROJO, border: `2px solid ${ROJO}`, padding: "10px 14px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>Quitar asignación</button>
              ) : <span />}
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setEditando(null)} style={{ background: "#fff", border: "2px solid #111", padding: "10px 16px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>Cancelar</button>
                <button disabled={enviando} onClick={() => guardar(false)} style={{ background: "#111", color: "#fff", border: "2px solid #111", padding: "10px 16px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit", opacity: enviando ? 0.6 : 1 }}>{enviando ? "Guardando…" : "Guardar"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReportesOperador({ registrosQR, esAdmin, onCambio }) {
  const [buscar, setBuscar] = useState("");
  const [viendo, setViendo] = useState(null);
  const [editando, setEditando] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const todos = useMemo(() => listaReportes(registrosQR), [registrosQR]);
  const lista = useMemo(() => {
    const b = buscar.trim().toLowerCase();
    if (!b) return todos;
    return todos.filter(({ rep }) => [rep.folio, rep.operador, rep.equipo, rep.cliente, rep.obra, rep.fecha].join(" ").toLowerCase().includes(b));
  }, [todos, buscar]);

  // por operador (A→Z) y dentro por semana (la más nueva primero); los días de la semana en orden
  const grupos = useMemo(() => {
    const ops = new Map();
    for (const it of lista) {
      if (!ops.has(it.colab)) ops.set(it.colab, { colab: it.colab, nombre: it.rep.operador || "Sin nombre", semanas: new Map(), total: 0 });
      const g = ops.get(it.colab);
      g.total++;
      if (!g.semanas.has(it.semana)) g.semanas.set(it.semana, []);
      g.semanas.get(it.semana).push(it);
    }
    return [...ops.values()]
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .map((g) => ({
        ...g,
        semanas: [...g.semanas.entries()]
          .sort((a, b) => ordenSemana(b[0]) - ordenSemana(a[0]))
          .map(([semana, items]) => ({ semana, items: items.sort((a, b) => aFecha(a.rep.fecha).localeCompare(aFecha(b.rep.fecha))) }))
      }));
  }, [lista]);
  // abierto/cerrado: lo que el usuario tocó; si no, al buscar se abre todo, y si no, solo la semana más nueva
  const [abiertos, setAbiertos] = useState({});
  const alternar = (k, actual) => setAbiertos((a) => ({ ...a, [k]: !actual }));
  const opAbierto = (g) => abiertos[g.colab] ?? (!!buscar.trim() || grupos.length === 1);
  const semAbierta = (g, s, i) => abiertos[g.colab + "|" + s.semana] ?? (!!buscar.trim() || i === 0);

  async function pdf(item) {
    setOcupado("pdf" + item.rep.folio);
    try { descargarArchivo(await reporteOperacionPdf(item.rep, await archivosDe(item.colab, item.rep))); }
    catch { setAviso({ ok: false, texto: "No se pudo hacer el PDF. Intenta de nuevo." }); }
    finally { setOcupado(""); }
  }

  async function borrar(item) {
    const ok = window.confirm(`¿Borrar el reporte ${item.rep.folio} de ${item.rep.operador} (${item.rep.fecha})?\n\nSe borran también sus fotos y firmas. No se puede deshacer.\nLa asistencia del día no se toca.`);
    if (!ok) return;
    setOcupado("borrar" + item.rep.folio);
    const { data, error } = await supabase.rpc("borrar_reporte_operacion", { p_semana: item.semana, p_colaborador: item.colab, p_dia: item.dia });
    setOcupado("");
    if (error) return setAviso({ ok: false, texto: error.code === "PGRST202" ? "Falta correr reportes_operador.sql en Supabase." : "No se pudo borrar. Intenta de nuevo." });
    if (!data.ok) return setAviso({ ok: false, texto: data.error });
    onCambio(item.semana, item.colab, item.dia, null);
    setAviso({ ok: true, texto: `Se borró el reporte ${data.folio}.` });
  }

  const th = { textAlign: "left", padding: "9px 10px", fontSize: 11, letterSpacing: 0.5, color: "#fff", background: "#111", whiteSpace: "nowrap" };
  const td = { padding: "9px 10px", borderBottom: "1px solid #eee", fontSize: 13, verticalAlign: "top" };
  const boton = (color = "#111") => ({ background: "#fff", color, border: `1.5px solid ${color}`, padding: "4px 9px", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" });

  return (
    <div className="panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0, textAlign: "left" }}>Reportes de operador</h3>
          <p style={{ margin: "2px 0 0", color: "#888", fontSize: 13.5 }}>
            {todos.length} {todos.length === 1 ? "reporte" : "reportes"} · los llenan los operadores desde el QR del equipo
            {!esAdmin && <span> · <IconoCandado style={{ width: 12, height: 12, color: "#c62828", verticalAlign: "-1px" }} /> solo un administrador edita o borra</span>}
          </p>
        </div>
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar folio, operador, equipo, cliente…" style={{ padding: "9px 12px", border: "1px solid #d8d8d8", minWidth: 260, fontSize: 14, fontFamily: "inherit" }} />
      </div>

      <AsignacionesOperadores esAdmin={esAdmin} />

      {aviso && (
        <div style={{ marginBottom: 12, padding: "10px 12px", background: aviso.ok ? "#eaf7ef" : "#fdecec", borderLeft: `4px solid ${aviso.ok ? "#1f8b4c" : ROJO}`, color: aviso.ok ? "#1b6e3d" : "#a32020", fontWeight: 700, fontSize: 13.5, display: "flex", justifyContent: "space-between" }}>
          <span>{aviso.texto}</span>
          <button onClick={() => setAviso(null)} style={{ border: "none", background: "none", cursor: "pointer", fontWeight: 800 }}>✕</button>
        </div>
      )}

      {lista.length === 0 ? (
        <div style={{ padding: "50px 20px", textAlign: "center", border: "2px dashed #e0e0e0", background: "#fafafa", color: "#888" }}>
          {todos.length ? "Ningún reporte coincide con la búsqueda." : "Todavía no hay reportes. Aparecen aquí cuando un operador llena su Reporte de Operación desde el QR."}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {grupos.map((g) => {
            const abierto = opAbierto(g);
            return (
              <div key={g.colab} style={{ border: "1px solid #e3e3e3" }}>
                <button onClick={() => alternar(g.colab, abierto)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: abierto ? "#111" : "#fafafa", color: abierto ? "#fff" : "#111", border: "none", padding: "12px 14px", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                  <span style={{ fontWeight: 900, fontSize: 15 }}>{g.nombre}</span>
                  <span style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.8, whiteSpace: "nowrap" }}>
                    {g.total} {g.total === 1 ? "reporte" : "reportes"} · {g.semanas.length} {g.semanas.length === 1 ? "semana" : "semanas"} {abierto ? "▲" : "▼"}
                  </span>
                </button>
                {abierto && (
                  <div style={{ padding: "8px 10px 12px", display: "grid", gap: 8 }}>
                    {g.semanas.map((s, i) => {
                      const sa = semAbierta(g, s, i);
                      const horas = sumaHoras(s.items);
                      return (
                        <div key={s.semana} style={{ border: "1px solid #eee" }}>
                          <button onClick={() => alternar(g.colab + "|" + s.semana, sa)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: "#f2f2f2", border: "none", borderLeft: `4px solid ${VINO}`, padding: "9px 12px", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                            <span style={{ fontWeight: 800, fontSize: 13.5 }}>{nombreSemana(s.semana, s.items[0]?.rep.fecha)}</span>
                            <span style={{ fontSize: 12, color: "#555", fontWeight: 700, whiteSpace: "nowrap" }}>
                              {s.items.length} {s.items.length === 1 ? "reporte" : "reportes"}{horas ? ` · ${Math.round(horas * 10) / 10} h` : ""} <span style={{ color: VINO }}>{sa ? "▲" : "▼"}</span>
                            </span>
                          </button>
                          {sa && (
                            <div style={{ overflowX: "auto", width: 0, minWidth: "100%" }}>{/* no ensancha la página: se desplaza dentro */}
                              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                  <tr>{["FOLIO", "FECHA", "EQUIPO", "CLIENTE / OBRA", "HORAS", "HORÓMETRO", "NOTAS", "ESTADO", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
                                </thead>
                                <tbody>
                                  {s.items.map((item) => {
                const { rep, reg } = item;
                return (
                  <tr key={item.semana + item.colab + item.dia}>
                    <td style={{ ...td, fontWeight: 900, color: VINO, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{rep.folio}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{rep.fecha}</td>
                    <td style={td}>{rep.equipo}</td>
                    <td style={td}>{[rep.cliente, rep.obra].filter(Boolean).join(" · ") || "—"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{rep.horasTrabajadas ? rep.horasTrabajadas + " h" : "—"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{rep.horometroInicial || "—"} → {rep.horometroFinal || "—"}</td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {rep.diesel && <span style={{ fontSize: 10.5, fontWeight: 800, background: "#fff1e0", color: "#8a4b00", padding: "1px 6px" }}>DIÉSEL {rep.litros} L</span>}
                        {rep.fueraServicio && <span style={{ fontSize: 10.5, fontWeight: 800, background: "#fdecec", color: ROJO, padding: "1px 6px" }}>FUERA {rep.horasFuera} h</span>}
                        {rep.servicioMecanico && <span style={{ fontSize: 10.5, fontWeight: 800, background: "#eef2ff", color: "#3949ab", padding: "1px 6px" }}>SERVICIO</span>}
                        {rep.editadoEn && <span title={"Editado por " + (rep.editadoPor || "") + " el " + rep.editadoEn} style={{ fontSize: 10.5, fontWeight: 800, background: "#f2f2f2", color: "#555", padding: "1px 6px" }}>EDITADO</span>}
                      </div>
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap", fontWeight: 800, color: reg.confirmado ? "#1f8b4c" : "#b26a00" }}>{reg.confirmado ? "Confirmado" : "Por confirmar"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: 5 }}>
                        <button style={boton()} onClick={() => setViendo(item)}>Ver</button>
                        <button style={boton()} disabled={ocupado === "pdf" + rep.folio} onClick={() => pdf(item)}>{ocupado === "pdf" + rep.folio ? "…" : "PDF"}</button>
                        {esAdmin && <button style={boton("#1565c0")} onClick={() => setEditando(item)}>Editar</button>}
                        {esAdmin && <button style={boton(ROJO)} disabled={ocupado === "borrar" + rep.folio} onClick={() => borrar(item)}>Borrar</button>}
                      </div>
                    </td>
                  </tr>
                );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viendo && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16 }} onClick={() => setViendo(null)}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 600, maxHeight: "92vh", overflowY: "auto", boxSizing: "border-box", padding: 24, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, textAlign: "left" }}>{viendo.rep.operador}</h3>
                <p style={{ margin: "2px 0 0", color: "#888", fontSize: 13.5 }}>{viendo.rep.fecha} · {viendo.rep.equipo}</p>
              </div>
              <button onClick={() => setViendo(null)} style={{ border: "none", background: "none", fontSize: 20, cursor: "pointer", fontWeight: 800 }}>✕</button>
            </div>
            <ReporteDelDia rep={viendo.rep} colaboradorId={viendo.colab} />
          </div>
        </div>
      )}

      {editando && (
        <EditarReporte item={editando} onCerrar={() => setEditando(null)} onGuardado={(reporte) => {
          onCambio(editando.semana, editando.colab, editando.dia, reporte);
          setAviso({ ok: true, texto: `Se guardaron los cambios del reporte ${reporte.folio}.` });
          setEditando(null);
        }} />
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { DIAS } from "../../utils/semanas";
import { hora12 } from "../../utils/hora12";
import { tieneQR, pendienteQR, pideCorreccion, puedeEntrarQR } from "../../utils/operadoresQR";
import { IconoCandado } from "../../components/Icons";
import { supabase } from "../../supabaseClient";
import { CAUSAS_FUERA, imprimirReporteOperacion, reporteOperacionPdf, descargarArchivo, compartirReporteOperacionPdf } from "../../utils/reporteOperacion";

/*
 * Asistencia por QR dentro de la pestaña Semanal.
 * Los operadores marcan su entrada y salida desde el QR del equipo (una vez cada una, la hora
 * queda fija); eso cae en la tabla asistencias_qr. Aquí la oficina lo ve en la celda del día y da
 * "Confirmar": se pasa a la asistencia (Asistió + entrada y salida) y el día queda confirmado.
 * Si el operador se equivocó y dio "Contactar a soporte", el día trae solicitudCorreccion:
 * solo un ADMINISTRADOR puede ajustar la hora y confirmarlo.
 */

const VERDE = "#2e7d32";
const AZUL = "#1565c0";
const AMARILLO = "#ffc107";
const ROJO = "#c62828";

// "Usuario: darwin | NIP: 2018" debajo del nombre (clic = cambiar usuario)
export function EtiquetaUsuarioQR({ c, nipPropio, nipGeneral, onClick }) {
  const tiene = puedeEntrarQR(c);
  return (
    <button className={"usuario-qr" + (tiene ? " con" : "")} onClick={onClick} title={tiene ? "Usuario y NIP para el QR del equipo (clic para cambiar el usuario)" : "Darle usuario para marcar asistencia con el QR del equipo"}
      style={{ marginTop: 6, background: tiene ? "#e8f5e9" : "#f1f1f1", border: "1px solid " + (tiene ? "#9fd3ad" : "#e0e0e0"), color: tiene ? VERDE : "#555", fontSize: 12, fontWeight: 700, cursor: "pointer", borderRadius: 0, padding: "4px 10px" }}>
      {tiene
        ? <>
            <span className="uqr-fila"><span className="uqr-et">Usuario</span><span className="uqr-val">{c.usuarioQR.trim().toLowerCase()}</span></span>
            <span className="uqr-fila">{nipPropio ? <><span className="uqr-et">NIP</span><span className="uqr-val" title="Tiene su NIP guardado (va cifrado, por eso no se ve el número)">✓ guardado</span></> : <><span className="uqr-et">NIP</span><span className="uqr-val">{nipGeneral}</span></>}</span>
          </>
        : "+ Usuario"}
    </button>
  );
}

// Fila "Entrada 09:24" dentro de la tarjetita de la celda
function FilaHora({ texto, hora, color }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6, padding: "1px 0" }}>
      <span style={{ fontSize: 9.5, fontWeight: 700, color: "#8a8a8a", textTransform: "uppercase", letterSpacing: 0.6 }}>{texto}</span>
      <span style={{ fontSize: 13, fontWeight: 800, color: hora ? color : "#c4c4c4", fontVariantNumeric: "tabular-nums" }}>{hora ? hora12(hora) : "—"}</span>
    </div>
  );
}

// Etiquetitas del reporte dentro de la celda: reporte, diésel, fuera de servicio
function MarcasReporte({ rep }) {
  if (!rep) return null;
  const chip = (texto, fondo, color) => <span style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: 0.3, background: fondo, color, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>{texto}</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 3, marginTop: 4 }}>
      {chip("REPORTE", "#e8f1fb", AZUL)}
      {rep.diesel && chip("DIÉSEL " + rep.litros + " L", "#fff1e0", "#8a4b00")}
      {rep.fueraServicio && chip("FUERA " + rep.horasFuera + " h", "#fdecec", ROJO)}
    </div>
  );
}

// Lo que marcó por QR, dentro de la celda del día
export function CeldaQR({ r, esAdmin, onAbrir, onConfirmar, onIncorrecto, onBorrar, onReiniciar }) {
  if (!tieneQR(r)) return null;

  // la oficina lo marcó como incorrecto: pastilla roja (clic para ver, ajustar la hora o confirmarlo)
  if (r.incorrecto && r.confirmado !== true && !pideCorreccion(r)) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, margin: "6px auto 0" }}>
        <button onClick={onAbrir} title={"Marcado como incorrecto · no pasó a la asistencia (clic para ver)" + (r.incorrectoMotivo ? "\nMotivo: " + r.incorrectoMotivo : "")}
          style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #f3c4c4", background: "#fdecec", borderRadius: 20, cursor: "pointer", fontSize: 10.5, fontWeight: 800, color: ROJO, padding: "3px 9px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          <span style={{ fontSize: 8.5, letterSpacing: 0.6 }}>QR ✗</span>
          Incorrecto
        </button>
        {esAdmin && onBorrar && (
          <button onClick={onBorrar} title="Borrar este registro del QR (la asistencia del día no se toca)" aria-label="Borrar registro incorrecto"
            style={{ width: 22, height: 22, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid #f3c4c4", background: "#fff", borderRadius: "50%", cursor: "pointer", color: ROJO, padding: 0 }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg>
          </button>
        )}
      </span>
    );
  }

  // ya confirmado: una pastilla verde discreta con sus horas
  if (!pendienteQR(r)) {
    return (
      <button onClick={onAbrir} title="Marcó por QR · ya confirmado (clic para ver)"
        style={{ display: "inline-flex", alignItems: "center", gap: 5, margin: "6px auto 0", border: "1px solid #cfe8d5", background: "#f1f9f3", borderRadius: 20, cursor: "pointer", fontSize: 11, fontWeight: 800, color: VERDE, padding: "7px 12px", minHeight: 30, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 8.5, letterSpacing: 0.6, opacity: 0.8 }}>QR ✓</span>
        {r.entrada ? hora12(r.entrada) : "—"} – {r.salida ? hora12(r.salida) : "—"}
        {(r.marcas || []).some((m) => m.sinSenal) && <span title="Marcó sin señal (hora del celular)">📴</span>}
        {r.reporte && <span title="Llenó su reporte del día" style={{ fontSize: 8.5, background: VERDE, color: "#fff", borderRadius: 8, padding: "0 5px" }}>R</span>}
      </button>
    );
  }

  const solicitud = pideCorreccion(r);
  const acento = solicitud ? ROJO : AMARILLO;
  return (
    <div style={{ margin: "8px auto 0", maxWidth: 150, background: "#fff", border: `1px solid ${solicitud ? "#f3c4c4" : "#f1dc9c"}`, borderTop: `3px solid ${acento}`, borderRadius: 6, boxShadow: "0 2px 6px rgba(0,0,0,.06)", textAlign: "left", overflow: "hidden" }}>
      <button onClick={onAbrir} title="Ver lo que marcó por QR"
        style={{ display: "block", width: "100%", border: "none", background: "transparent", cursor: "pointer", padding: "6px 9px 5px", fontFamily: "inherit" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3 }}>
          <span style={{ fontSize: 8.5, fontWeight: 900, letterSpacing: 0.8, color: "#fff", background: solicitud ? ROJO : "#b38600", padding: "1px 5px", borderRadius: 3 }}>QR</span>
          <span style={{ fontSize: 9.5, fontWeight: 800, color: solicitud ? ROJO : "#8a6d00", whiteSpace: "nowrap" }}>{solicitud ? "⚠ Pide corregir" : "Por confirmar"}</span>
        </div>
        <FilaHora texto="Entrada" hora={r.entrada} color="#1b6e3d" />
        <FilaHora texto="Salida" hora={r.salida} color="#333" />
        {(r.marcas || []).some((m) => m.sinSenal) && <div title="La marcó sin señal con la hora del celular; revisa el detalle" style={{ fontSize: 9.5, fontWeight: 800, color: "#8a6d00", marginTop: 2 }}>📴 Sin señal: revisar</div>}
        <MarcasReporte rep={r.reporte} />
      </button>
      {solicitud ? (
        esAdmin ? (
          <button onClick={onAbrir} title="Ajustar la hora y confirmar"
            style={{ display: "block", width: "100%", border: "none", background: ROJO, color: "#fff", cursor: "pointer", padding: "6px 0", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", fontFamily: "inherit" }}>
            ✎ Editar hora
          </button>
        ) : (
          <div style={{ borderTop: "1px solid #f3c4c4", background: "#fdecec", color: ROJO, padding: "5px 6px", fontSize: 9.5, fontWeight: 700, textAlign: "center", lineHeight: 1.25 }}>
            Lo corrige un administrador
          </div>
        )
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <button onClick={onConfirmar} title="Está bien: pasarlo a la asistencia"
            style={{ border: "none", background: VERDE, color: "#fff", cursor: "pointer", padding: "6px 0", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", fontFamily: "inherit" }}>
            ✓ Confirmar
          </button>
          {onIncorrecto && (
            <button onClick={onIncorrecto} title="Está mal: no pasa a la asistencia"
              style={{ border: "none", borderTop: "1px solid #fff", background: ROJO, color: "#fff", cursor: "pointer", padding: "5px 0", fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", fontFamily: "inherit" }}>
              ✗ Incorrecto
            </button>
          )}
          {esAdmin && onReiniciar && (
            <button onClick={onReiniciar} title="Se equivocó al marcar: borrar su entrada y salida para que las vuelva a marcar"
              style={{ border: "none", borderTop: "1px solid #e3e3e3", background: "#f4f4f4", color: "#444", cursor: "pointer", padding: "5px 0", fontSize: 10.5, fontWeight: 800, whiteSpace: "nowrap", fontFamily: "inherit" }}>
              ↺ Reiniciar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Aviso arriba de la tabla con los días por confirmar y los que piden corrección
export function AvisoPendientesQR({ pendientes, solicitudes = [], esAdmin, nipGeneral, onConfirmarTodos }) {
  const n = pendientes;
  return (
    <>
      {solicitudes.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fdecec", borderLeft: `5px solid ${ROJO}`, padding: "10px 16px", marginBottom: 10, fontSize: 13.5, textAlign: "left" }}>
          <span style={{ color: "#5a1212" }}>
            <b>⚠ {solicitudes.length === 1 ? "1 operador pidió" : `${solicitudes.length} operadores pidieron`} corregir su hora:</b>{" "}
            {solicitudes.map((s) => `${s.nombre} (${s.dia})`).join(", ")}.{" "}
            {esAdmin ? "Da clic en “✎ Editar hora” en su celda." : "Solo un administrador puede corregirla."}
          </span>
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: n ? "#fff8e1" : "#e8f1fb", borderLeft: `5px solid ${n ? AMARILLO : AZUL}`, padding: "10px 16px", marginBottom: 16, fontSize: 13.5, textAlign: "left" }}>
        <span style={{ color: "#333" }}>
          {n
            ? <><b>{n} día{n === 1 ? "" : "s"} marcado{n === 1 ? "" : "s"} por QR</b> {n === 1 ? "espera" : "esperan"} que {n === 1 ? "lo confirmes" : "los confirmes"} (recuadro amarillo en la celda).</>
            : <>Los operadores marcan su entrada y salida con el QR del equipo (su usuario y el NIP <b>{nipGeneral}</b>). Aparece aquí en amarillo para que lo confirmes.</>}
        </span>
        {n > 0 && (
          <button className="btn-sys" onClick={onConfirmarTodos}
            style={{ background: VERDE, color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "9px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "'Montserrat',sans-serif" }}>
            ✓ Confirmar todos ({n})
          </button>
        )}
      </div>
    </>
  );
}

// la hora se guardó en la zona del celular del trabajador (otro estado): se dice cuál
const ZONAS_TEXTO = { "America/Merida": "hora del centro", "America/Mexico_City": "hora del centro", "America/Monterrey": "hora del centro",
  "America/Matamoros": "hora del centro", "America/Bahia_Banderas": "hora del centro", "America/Chihuahua": "hora del centro",
  "America/Mazatlan": "hora del Pacífico", "America/Hermosillo": "hora del Pacífico", "America/Ciudad_Juarez": "hora de Chihuahua",
  "America/Ojinaga": "hora de Chihuahua", "America/Tijuana": "hora del noroeste" };
const zonaMarca = (mk) => (mk.zona && mk.zona !== "America/Cancun" ? ZONAS_TEXTO[mk.zona] || mk.zona : "");

const textoMarca = (mk) => {
  if (mk.tipo === "solicitud") return <b style={{ color: ROJO }}>Pidió corrección a soporte a las {hora12(mk.hora)}</b>;
  if (mk.tipo === "correccion") {
    const a = mk.antes || {};
    return <><b>Corrigió a las {hora12(mk.hora)}</b> · entrada {hora12(mk.entrada) || "—"}, salida {hora12(mk.salida) || "—"} <span style={{ color: "#888" }}>(antes {hora12(a.entrada) || "—"} a {hora12(a.salida) || "—"})</span></>;
  }
  return <><b>{mk.tipo === "entrada" ? "Entrada" : "Salida"} {hora12(mk.hora)}</b>{zonaMarca(mk) && <span title="Hora de la zona donde está el trabajador (la de su celular)" style={{ color: "#1d4f91", fontWeight: 700 }}> ({zonaMarca(mk)})</span>} · {mk.equipo}{mk.horometro ? " · horómetro " + mk.horometro : ""}{mk.sinSenal && <span title="La marcó sin señal con la hora del celular; llegó después" style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: "#8a6d00", background: "#fff6d8", border: "1px solid #e0c96a", padding: "0 6px" }}>📴 sin señal · llegó {hora12(mk.llego)}</span>}</>;
};

// Reporte del día que llenó el operador (comida, horas, diésel, fuera de servicio, encargado, trabajos)
const NOMBRES_ARCHIVO = { fotoHoroInicial: "Horómetro inicial", fotoHoroFinal: "Horómetro final", firmaOperador: "Firma del operador", firmaSupervisor: "Firma del supervisor", firmaCliente: "Firma del cliente" };

// Reporte de Operación que llenó el operador (con fotos del horómetro y firmas)
export function ReporteDelDia({ rep, colaboradorId }) {
  const [archivos, setArchivos] = useState(null); // null = cargando
  const [grande, setGrande] = useState("");
  const [pdfOcupado, setPdfOcupado] = useState("");
  const conPdf = async (que, fn) => { setPdfOcupado(que); try { await fn(await reporteOperacionPdf(rep, archivos || {})); } catch { alert("No se pudo hacer el PDF. Intenta de nuevo."); } setPdfOcupado(""); };
  const clave = rep ? colaboradorId + "|" + rep.fecha + "|" + (rep.archivos || []).join(",") + "|" + rep.guardadoEn : "";
  const [cargado, setCargado] = useState("");
  if (rep && clave !== cargado) {
    setCargado(clave);
    setArchivos(null);
  }
  const fechaRep = rep?.fecha || "";
  useEffect(() => {
    if (!clave) return;
    let vivo = true;
    const iso = fechaRep.split("/").reverse().join("-");
    supabase.from("reporte_qr_archivos").select("data").eq("data->>colaborador", colaboradorId).eq("data->>fecha", iso)
      .then(({ data }) => { if (vivo) setArchivos(Object.fromEntries((data || []).map((x) => [x.data.tipo, x.data.contenido]))); });
    return () => { vivo = false; };
  }, [clave, colaboradorId, fechaRep]);
  if (!rep) return <div style={{ fontSize: 12.5, color: "#999", marginBottom: 16 }}>El operador todavía no llena su reporte de operación.</div>;

  const fechaC = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
  const h = (x) => (x ? x + " h" : "—");
  const filas = [
    ["Cliente / obra", [rep.cliente, rep.obra].filter(Boolean).join(" · ") || "—"],
    ["Contacto", rep.contacto || "—"],
    ["Ubicación", rep.ubicacion || "—"],
    ["Jornada", `${rep.inicioTrabajos || "—"} a ${rep.finJornada || "—"}`],
    ["Comida", rep.comidaInicio ? `${rep.comidaInicio} a ${rep.comidaFin}` : "Sin comida"],
    ["Horas trabajadas", h(rep.horasTrabajadas) + (rep.tiempoExtra ? " · extra " + h(rep.tiempoExtra) : "")],
    ["Fuera de servicio", rep.fueraServicio ? <b style={{ color: ROJO }}>{h(rep.horasFuera)}{rep.causaFuera ? " · " + CAUSAS_FUERA[rep.causaFuera] : ""}{rep.motivoFuera ? " · " + rep.motivoFuera : ""}</b> : "No"],
    ["Horómetro", `${rep.horometroInicial || "—"} → ${rep.horometroFinal || "—"}`],
    ["Diésel", rep.diesel ? <b style={{ color: "#8a4b00" }}>{rep.litros} L · {fechaC(rep.fechaDiesel)}{rep.horaDiesel ? " " + rep.horaDiesel : ""}{rep.horometroDiesel ? " · horómetro " + rep.horometroDiesel : ""} · cargó {rep.cargoDiesel}</b> : "No"],
    ["Servicio mecánico", rep.servicioMecanico ? <span><b>Falla:</b> {rep.fallaReportada || "—"}<br /><b>Solución:</b> {rep.solucion || "—"}{rep.realizoServicio ? <><br /><b>Lo hizo:</b> {rep.realizoServicio}</> : null}</span> : "No"],
    ["Refacciones", rep.refacciones || "—"],
    ["Trabajos realizados", rep.trabajos || "—"],
    ["Observaciones", rep.observaciones || "—"],
    ["Supervisor de obra", rep.encargado || "—"],
    ["Cliente (firma)", rep.nombreCliente || "—"]
  ];
  const lista = Object.entries(archivos || {});
  const boton = { background: "#fff", color: "#111", border: "2px solid #111", borderRadius: 0, padding: "8px 12px", fontWeight: 800, fontSize: 12.5, cursor: "pointer", fontFamily: "'Montserrat',sans-serif", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 };
  return (
    <div style={{ border: "1px solid #e3e3e3", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, background: "#111", color: "#fff", padding: "7px 12px", fontSize: 12, fontWeight: 800, letterSpacing: 0.6 }}>
        <span>REPORTE DE OPERACIÓN{rep.folio ? " · " + rep.folio : ""}</span>
        <span style={{ fontWeight: 600, opacity: 0.75 }}>guardado {rep.guardadoEn}</span>
      </div>
      {filas.map(([k, v]) => (
        <div key={k} style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10, padding: "6px 12px", borderTop: "1px solid #f0f0f0", fontSize: 13, lineHeight: 1.45 }}>
          <span style={{ color: "#888", fontWeight: 700 }}>{k}</span>
          <span style={{ whiteSpace: "pre-wrap", color: "#222" }}>{v}</span>
        </div>
      ))}
      <div style={{ padding: "8px 12px 12px", borderTop: "1px solid #f0f0f0" }}>
        {archivos === null ? (
          <span style={{ fontSize: 12.5, color: "#999" }}>Cargando fotos y firmas…</span>
        ) : lista.length === 0 ? (
          <span style={{ fontSize: 12.5, color: "#999" }}>Sin fotos ni firmas.</span>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {lista.map(([k, src]) => (
              <button key={k} type="button" onClick={() => setGrande(src)} title="Ver grande" style={{ border: "1px solid #ddd", background: "#fafafa", padding: 4, cursor: "zoom-in", textAlign: "center" }}>
                <img src={src} alt={NOMBRES_ARCHIVO[k] || k} style={{ width: 96, height: 72, objectFit: "contain", display: "block", background: "#fff" }} />
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "#555" }}>{NOMBRES_ARCHIVO[k] || k}</span>
              </button>
            ))}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button type="button" style={boton} disabled={archivos === null || !!pdfOcupado} onClick={() => conPdf("descargar", async (pdf) => descargarArchivo(pdf))}>{pdfOcupado === "descargar" ? "Preparando…" : "Descargar PDF"}</button>
          <button type="button" style={boton} disabled={archivos === null} onClick={() => imprimirReporteOperacion(rep, archivos || {})}>Imprimir</button>
          <button type="button" style={{ ...boton, borderColor: "#1faa55", color: "#137a3c" }} disabled={archivos === null || !!pdfOcupado}
            onClick={() => { setPdfOcupado("enviar"); compartirReporteOperacionPdf(rep, archivos || {}, { enlaceWhatsApp: "https://wa.me/?text=" + encodeURIComponent(`Reporte de operación ${rep.folio} · ${rep.operador} · ${rep.fecha} (PDF adjunto)`) }).catch(() => alert("No se pudo hacer el PDF. Intenta de nuevo.")).finally(() => setPdfOcupado("")); }}>
            {pdfOcupado === "enviar" ? "Preparando…" : "Enviar PDF por WhatsApp"}
          </button>
        </div>
      </div>
      {grande && (
        <div onClick={(e) => { e.stopPropagation(); setGrande(""); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.8)", zIndex: 2100, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, cursor: "zoom-out" }}>
          <img src={grande} alt="Foto" style={{ maxWidth: "100%", maxHeight: "100%", background: "#fff" }} />
        </div>
      )}
    </div>
  );
}

// Detalle de un día marcado por QR: ver marcas, (admin) ajustar la hora, y confirmar
export default function DetalleQR({ c, i, fecha, r, manual, esAdmin, onConfirmar, onBorrar, onReiniciar, onCerrar }) {
  const [edicion, setEdicion] = useState({ entrada: r.entrada || "", salida: r.salida || "" });
  const solicitud = pideCorreccion(r);
  const btn = (fondo, color = "#fff") => ({ background: fondo, color, border: "2px solid #111", borderRadius: 0, padding: "10px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "'Montserrat',sans-serif" });
  const puedeConfirmar = esAdmin || !solicitud;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000, padding: 16 }} onClick={onCerrar}>
      <div style={{ background: "#fff", width: "100%", maxWidth: 600, maxHeight: "92vh", overflowY: "auto", boxSizing: "border-box", padding: 26, border: "3px solid #111", boxShadow: "8px 8px 0 #111", textAlign: "left" }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 2px", textAlign: "left" }}>{c.nombre}</h3>
        <p style={{ color: "#888", margin: "0 0 16px", fontSize: 14 }}>
          {DIAS[i]} {fecha} · marcado por QR · {solicitud ? <b style={{ color: ROJO }}>pide corrección</b> : r.confirmado ? <b style={{ color: VERDE }}>confirmado</b> : r.incorrecto ? <b style={{ color: ROJO }}>marcado como incorrecto (no pasó a la asistencia)</b> : <b style={{ color: "#b26a00" }}>por confirmar</b>}
        </p>

        {solicitud && (
          <div style={{ background: "#fdecec", borderLeft: `4px solid ${ROJO}`, padding: "10px 14px", marginBottom: 12, fontSize: 13, lineHeight: 1.5, color: "#5a1212" }}>
            <b>Contactó a soporte a las {hora12(r.solicitudCorreccion.hora)}</b> porque se equivocó al marcar.
            {esAdmin ? " Pon la hora correcta (te la mandó por WhatsApp) y confirma." : " Solo un administrador puede corregir la hora y confirmarlo."}
          </div>
        )}

        <div style={{ background: "#e8f1fb", borderLeft: `4px solid ${AZUL}`, padding: "10px 14px", marginBottom: 16, fontSize: 13, lineHeight: 1.6 }}>
          {(r.marcas || []).length ? r.marcas.map((mk, k) => <div key={k}>{textoMarca(mk)}</div>) : <span style={{ color: "#777" }}>Sin marcas guardadas.</span>}
          {r.editadoEnOficina && <div style={{ color: "#8a6d00", fontWeight: 700, marginTop: 4 }}>Horas ajustadas en oficina.</div>}
        </div>

        <ReporteDelDia rep={r.reporte} colaboradorId={c.id} />

        <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
          {[["entrada", "Entrada"], ["salida", "Salida"]].map(([k, t]) => (
            <label key={k} style={{ flex: 1, fontSize: 13, fontWeight: 700, color: "#777" }}>{t}
              <input type="time" value={edicion[k]} disabled={!esAdmin} onChange={(e) => setEdicion({ ...edicion, [k]: e.target.value })}
                style={{ width: "100%", padding: "11px 12px", border: "2px solid #222", borderRadius: 0, fontSize: 14, boxSizing: "border-box", marginTop: 6, background: esAdmin ? "#fff" : "#f3f3f3", color: esAdmin ? "#111" : "#666" }} />
            </label>
          ))}
        </div>
        {!esAdmin && <div style={{ fontSize: 12, color: "#999", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}><IconoCandado style={{ width: 14, height: 14, flex: "0 0 auto", color: "#c62828" }} /> Solo un administrador puede cambiar la hora que marcó el operador.</div>}

        <div style={{ fontSize: 12.5, color: "#666", margin: "8px 0 16px" }}>
          En la asistencia este día: <b>{manual.estado === "A" ? "Asistió" : manual.estado === "F" ? "Falta" : "sin marcar"}</b>
          {(manual.entrada || manual.salida) ? ` · ${hora12(manual.entrada) || "—"} a ${hora12(manual.salida) || "—"}` : ""}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
          {esAdmin ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onReiniciar && <button style={btn("#fff", "#111")} onClick={onReiniciar} title="Borra su entrada y salida para que las vuelva a marcar; el bot le avisa">↺ Reiniciar (volver a marcar)</button>}
              <button style={btn("#fff", "#b00020")} onClick={onBorrar}>Borrar lo del QR</button>
            </div>
          ) : <span />}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn("#eee", "#111")} onClick={onCerrar}>Cerrar</button>
            {puedeConfirmar && (
              <button style={btn(VERDE)} onClick={() => onConfirmar(esAdmin ? edicion : { entrada: r.entrada || "", salida: r.salida || "" })}>
                {solicitud ? "✓ Guardar y confirmar" : "✓ Confirmar"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// La oficina registra a mano la entrada (y después la salida) de un operador que no pudo marcarla.
// Queda en su registro del día como si la hubiera marcado ("registrada por la oficina"): así ya puede
// marcar su salida con la app o el bot. Después se confirma como cualquier otro día.
const ahoraHHMM = () => { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
export function RegistroManualQR({ r, esHoy, onRegistrar }) {
  const tipo = !r?.entrada ? "entrada" : !r?.salida ? "salida" : null;
  const [hora, setHora] = useState(esHoy ? ahoraHHMM() : "");
  const [horo, setHoro] = useState("");
  const [guardando, setGuardando] = useState(false);
  if (!tipo || r?.confirmado) return null;
  const campo = { width: "100%", padding: "10px 11px", border: "2px solid #222", borderRadius: 0, fontSize: 14, boxSizing: "border-box", marginTop: 5, fontFamily: "inherit" };
  const registrar = async () => {
    setGuardando(true);
    try { await onRegistrar(tipo, hora, horo.trim()); } finally { setGuardando(false); }
  };
  return (
    <div className="registro-mano" style={{ border: "2px dashed #1d4f91", background: "#f5f9ff", padding: "12px 14px", marginBottom: 16, textAlign: "left" }}>
      <div style={{ fontWeight: 800, color: "#1d4f91", fontSize: 13.5 }}>Registrar su {tipo} a mano</div>
      <div style={{ fontSize: 12, color: "#555", margin: "3px 0 8px", lineHeight: 1.45 }}>
        {tipo === "entrada"
          ? "Si no pudo marcar su entrada. Después él marca su salida con la app o el bot."
          : `Entró a las ${hora12(r.entrada)}. Si no pudo marcar su salida, regístrala aquí.`}
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <label style={{ flex: 1, fontSize: 12, fontWeight: 700, color: "#666" }}>Hora de {tipo}
          <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} style={campo} />
        </label>
        <label style={{ flex: 1, fontSize: 12, fontWeight: 700, color: "#666" }}>Horómetro (si lo sabes)
          <input inputMode="decimal" value={horo} onChange={(e) => setHoro(e.target.value.replace(/[^\d.,]/g, "").slice(0, 10))} placeholder="Ej. 1500" style={campo} />
        </label>
      </div>
      <button type="button" disabled={!hora || guardando} onClick={registrar}
        style={{ marginTop: 10, width: "100%", background: hora ? "#1d4f91" : "#9bb0cc", color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "10px 14px", fontWeight: 800, fontSize: 13, cursor: hora ? "pointer" : "default", fontFamily: "'Montserrat',sans-serif" }}>
        {guardando ? "Guardando…" : `Registrar ${tipo}${hora ? " a las " + hora12(hora) : ""}`}
      </button>
    </div>
  );
}

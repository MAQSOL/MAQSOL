import { useState } from "react";
import { supabase } from "../supabaseClient";
import FirmaEnLinea from "../components/FirmaEnLinea";
import { tarjeta, etiqueta, campo, botonGrande } from "../utils/estilosQR";
import { fotoComprimida } from "../utils/fotoComprimida";
import { CAUSAS_FUERA, compartirReporteOperacionPdf, reporteOperacionPdf, descargarArchivo } from "../utils/reporteOperacion";
import { enlaceWhatsApp } from "../utils/contactoMaqsol";

/*
 * Reporte de Operación del operador, igual a la hoja en papel (supabase/asistencia_qr_reporte_operacion.sql):
 * obra, máquina, jornada, horómetro con foto, combustible, servicio mecánico, refacciones,
 * trabajos, observaciones y firmas. Se llena después de marcar la entrada y se puede corregir
 * mientras la oficina no confirme el día. El diésel cae solo en Cargas de Diésel.
 */

const REPORTE_VACIO = {
  cliente: "", contacto: "", obra: "", ubicacion: "",
  inicioTrabajos: "", comidaInicio: "", comidaFin: "", finJornada: "", horasTrabajadas: "", tiempoExtra: "",
  fueraServicio: false, horasFuera: "", causaFuera: "", motivoFuera: "",
  horometroInicial: "", horometroFinal: "",
  diesel: false, litros: "", fechaDiesel: "", horaDiesel: "", horometroDiesel: "", cargoDiesel: "",
  servicioMecanico: false, fallaReportada: "", solucion: "", realizoServicio: "",
  refacciones: "", trabajos: "", observaciones: "", encargado: "", nombreCliente: ""
};
// horario normal de comida: el operador solo confirma; si fue otro, lo captura
const COMIDA_NORMAL = { comidaInicio: "13:00", comidaFin: "14:00" };
const aISO = (ddmmyyyy) => { const [d, m, y] = (ddmmyyyy || "").split("/"); return y ? `${y}-${m}-${d}` : ""; };
const minutos = (h) => { const [a, b] = (h || "").split(":").map(Number); return isNaN(a) || isNaN(b) ? null : a * 60 + b; };
const soloNumero = (t) => t.replace(/[^\d.,]/g, "");

// horas entre inicio y final, menos la comida (para sugerirlas)
function horasSugeridas(inicio, final, ini, fin) {
  const e = minutos(inicio), s = minutos(final);
  if (e === null || s === null || s <= e) return "";
  const ci = minutos(ini), cf = minutos(fin);
  const comida = ci !== null && cf !== null && cf > ci ? Math.max(0, Math.min(cf, s) - Math.max(ci, e)) : 0;
  return String(Math.round(((s - e - comida) / 60) * 10) / 10);
}

// lo último que escribió de la obra en este celular, para no capturarlo cada día
const leerObra = (token) => { try { return JSON.parse(localStorage.getItem("qr_obra_" + token) || "{}"); } catch { return {}; } };
const guardarObra = (token, r) => { try { localStorage.setItem("qr_obra_" + token, JSON.stringify({ cliente: r.cliente, contacto: r.contacto, obra: r.obra, ubicacion: r.ubicacion, encargado: r.encargado })); } catch { /* sin almacenamiento */ } };

function SiNo({ valor, onCambio }) {
  const b = (activo, color) => ({ flex: 1, padding: "11px 0", border: "2px solid " + (activo ? color : "#d8d8d8"), background: activo ? color : "#fff", color: activo ? "#fff" : "#555", fontWeight: 800, fontSize: 15, cursor: "pointer", borderRadius: 0 });
  return (
    <div style={{ display: "flex", gap: 8, maxWidth: 260 }}>
      <button type="button" style={b(valor === true, "#1f8b4c")} onClick={() => onCambio(true)}>Sí</button>
      <button type="button" style={b(valor === false, "#555")} onClick={() => onCambio(false)}>No</button>
    </div>
  );
}

function Pregunta({ titulo, children }) {
  return (
    <div style={{ padding: "14px 0", borderTop: "1px solid #eee" }}>
      {titulo && <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10, color: "#222" }}>{titulo}</div>}
      {children}
    </div>
  );
}

// barra gris como en la hoja de papel
const Seccion = ({ children }) => (
  <div style={{ background: "#e4e4e4", color: "#333", fontWeight: 900, fontSize: 12.5, letterSpacing: 1, textAlign: "center", padding: "8px 10px", margin: "18px 0 0" }}>{children}</div>
);

const Campo = ({ texto, children }) => <label style={etiqueta}>{texto}{children}</label>;
// "17:05" → "5:05 p. m." (en el celular el reloj sale en a. m. / p. m.)
const hora12 = (h) => {
  const [hh, mm] = String(h || "").split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return h;
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
};
// qué está mal entre la hora de inicio y la final (o "" si está bien)
// las horas salen de su entrada y salida del QR; si están mal, solo la oficina las corrige
function problemaJornada(inicio, fin) {
  if (!inicio || !fin || fin > inicio) return "";
  const avisa = " Avisa a la oficina con «Contactar a soporte por WhatsApp» (arriba) para que la corrija; después vuelve a abrir el QR y ya podrás guardar.";
  if (fin === inicio) return `Tu entrada y tu salida quedaron a la misma hora (${hora12(inicio)}).` + avisa;
  return `Tu salida (${hora12(fin)}) quedó antes que tu entrada (${hora12(inicio)}).` + avisa;
}

function FotoHorometro({ valor, onCambio, deshabilitado }) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const elegir = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setError("");
    setCargando(true);
    try { onCambio(await fotoComprimida(archivo)); } catch (err) { setError(err.message); }
    setCargando(false);
  };
  return (
    <div style={{ marginTop: 8 }}>
      {valor ? (
        <div style={{ position: "relative" }}>
          <img src={valor} alt="Foto del horómetro" style={{ width: "100%", maxHeight: 220, objectFit: "contain", background: "#f4f4f4", border: "1px solid #ddd", display: "block" }} />
          {!deshabilitado && (
            <div style={{ display: "flex", gap: 14, marginTop: 6 }}>
              <label style={{ color: "#1565c0", fontWeight: 700, fontSize: 13.5, cursor: "pointer" }}>Cambiar foto<input type="file" accept="image/*" capture="environment" onChange={elegir} style={{ display: "none" }} /></label>
              <button type="button" onClick={() => onCambio("")} style={{ border: "none", background: "none", color: "#b00020", fontWeight: 700, cursor: "pointer", padding: 0, fontSize: 13.5 }}>Quitar</button>
            </div>
          )}
        </div>
      ) : (
        <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px 10px", border: "2px dashed #bbb", background: "#fafafa", color: "#333", fontWeight: 800, fontSize: 14.5, cursor: deshabilitado ? "default" : "pointer" }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><circle cx="12" cy="13" r="4" /></svg>
          {cargando ? "Preparando foto…" : "Tomar foto del horómetro"}
          <input type="file" accept="image/*" capture="environment" onChange={elegir} disabled={deshabilitado} style={{ display: "none" }} />
        </label>
      )}
      {error && <div style={{ color: "#b00020", fontSize: 13, marginTop: 6 }}>{error}</div>}
    </div>
  );
}

export default function ReporteOperacionQR({ token, sesion, eq: eqQR, onGuardado }) {
  // lo que asignó la oficina (obra y máquina) manda sobre lo demás
  const asig = sesion.asignacion || {};
  const asignado = (k) => !!asig[k];
  const eq = asig.equipoId ? { tipo: asig.equipoTipo, marca: asig.marca, modelo: asig.modelo, serie: asig.serie } : eqQR;
  const [rep, setRep] = useState(() => {
    const fijo = { cliente: asig.cliente, contacto: asig.contacto, obra: asig.obra, ubicacion: asig.ubicacion, encargado: asig.supervisor };
    const soloAsignado = Object.fromEntries(Object.entries(fijo).filter(([, v]) => v));
    if (sesion.reporte) return { ...REPORTE_VACIO, ...sesion.reporte, ...soloAsignado };
    // nuevo: se llena con lo asignado, la renta activa del equipo, lo último de este celular y lo que marcó al entrar
    const renta = sesion.obraActual || {};
    const local = leerObra(token);
    const de = (k, alterno = "") => renta[k] || local[k] || alterno;
    return {
      ...REPORTE_VACIO,
      cliente: de("cliente"), contacto: de("contacto"), obra: de("obra"), ubicacion: de("ubicacion"),
      encargado: renta.supervisor || local.encargado || "",
      ...soloAsignado,
      inicioTrabajos: sesion.entrada || "", finJornada: sesion.salida || "",
      horometroInicial: sesion.horoEntrada || "", horometroFinal: sesion.horoSalida || ""
    };
  });
  const [archivos, setArchivos] = useState(() => ({ ...(sesion.archivos || {}) }));
  const [cambiosArch, setCambiosArch] = useState({}); // solo lo que cambió se manda
  // null = no ha contestado · true = comió de 1 a 2 · false = otro horario (o no comió)
  const [comidaOk, setComidaOk] = useState(() => {
    const r = sesion.reporte;
    if (!r) return null;
    return r.comidaInicio === COMIDA_NORMAL.comidaInicio && r.comidaFin === COMIDA_NORMAL.comidaFin;
  });
  // lo que marque después (entrada, salida, horómetro) llena lo que siga vacío
  const marcas = [sesion.entrada, sesion.salida, sesion.horoEntrada, sesion.horoSalida].join("|");
  const [marcasVistas, setMarcasVistas] = useState(marcas);
  if (marcas !== marcasVistas) {
    setMarcasVistas(marcas);
    setRep((r) => ({
      ...r,
      inicioTrabajos: r.inicioTrabajos || sesion.entrada || "",
      finJornada: r.finJornada || sesion.salida || "",
      horometroInicial: r.horometroInicial || sesion.horoEntrada || "",
      horometroFinal: r.horometroFinal || sesion.horoSalida || ""
    }));
  }
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState(null);
  const [firmasPendientes, setFirmasPendientes] = useState({}); // firmas con trazos sin "Guardar firma"
  const [pdfOcupado, setPdfOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const pendiente = (k) => (v) => setFirmasPendientes((p) => ({ ...p, [k]: v }));
  const set = (k, v) => { setRep((r) => ({ ...r, [k]: v })); setRes(null); };
  const setArch = (k, v) => { setArchivos((a) => ({ ...a, [k]: v })); setCambiosArch((c) => ({ ...c, [k]: v })); setRes(null); };
  // si la oficina ya editó el reporte, mandan sus horas; si no, las de la entrada y salida del QR
  const inicioFijo = rep.editadoEn ? rep.inicioTrabajos : sesion.entrada || "";
  const finFijo = rep.editadoEn ? rep.finJornada : sesion.salida || "";
  const sugeridas = horasSugeridas(inicioFijo, finFijo, rep.comidaInicio, rep.comidaFin);
  const bloqueado = !!sesion.confirmado;
  const hoy = aISO(sesion.fecha);
  const hace7 = (() => { const d = new Date(hoy + "T12:00:00"); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10); })();

  async function guardar(e) {
    e.preventDefault();
    setRes(null);
    if (comidaOk === null) return setRes({ ok: false, error: "Contesta si tu hora de comida fue de 1:00 a 2:00." });
    if (Object.values(firmasPendientes).some(Boolean)) return setRes({ ok: false, error: "Hay una firma sin guardar: toca «Guardar firma» o bórrala." });
    if (rep.diesel && !rep.fechaDiesel) return setRes({ ok: false, error: "Pon la fecha de la carga de diésel." });
    if (problemaJornada(inicioFijo, finFijo)) {
      document.getElementById("campo-fin-jornada")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setRes({ ok: false, error: problemaJornada(inicioFijo, finFijo) });
    }
    setEnviando(true);
    const { data, error } = await supabase.rpc("guardar_reporte_qr", { p_token: token, p_colaborador: sesion.id, p_nip: sesion.nip, p_reporte: { ...rep, inicioTrabajos: inicioFijo, finJornada: finFijo, archivos: cambiosArch } });
    setEnviando(false);
    if (error) return setRes({ ok: false, error: error.code === "PGRST202" ? "El reporte todavía no está activado. Avisa a la oficina de MAQSOL." : "No se pudo guardar. Revisa tu señal e intenta de nuevo." });
    if (!data.ok) return setRes(data);
    setRep({ ...REPORTE_VACIO, ...data.reporte });
    setCambiosArch({});
    guardarObra(token, data.reporte);
    onGuardado(data.reporte, archivos);
    setRes({ ok: true, hora: data.hora });
  }

  async function descargarPdf() {
    setPdfOcupado("descargar"); setAviso("");
    try { descargarArchivo(await reporteOperacionPdf(guardadoActual(), archivos)); }
    catch { setAviso("No se pudo hacer el PDF. Intenta de nuevo."); }
    setPdfOcupado("");
  }
  async function enviarPdf() {
    setPdfOcupado("enviar"); setAviso("");
    try {
      const r = guardadoActual();
      const como = await compartirReporteOperacionPdf(r, archivos, { enlaceWhatsApp: enlaceWhatsApp(`Les mando mi reporte de operación ${r.folio} del ${r.fecha} (${r.operador}). Va el PDF adjunto.`) });
      if (como === "descargado") setAviso("Se descargó el PDF y se abrió WhatsApp: adjúntalo en el chat con el clip 📎.");
    } catch { setAviso("No se pudo hacer el PDF. Intenta de nuevo."); }
    setPdfOcupado("");
  }

  if (!sesion.entrada) {
    return (
      <div style={tarjeta}>
        <h3 style={{ margin: "0 0 6px" }}>Reporte de operación</h3>
        <p style={{ color: "#777", margin: 0, fontSize: 14 }}>Marca tu entrada para llenar el reporte del día.</p>
      </div>
    );
  }

  const dos = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 };
  const area = (k, max, ph, alto = 80) => (
    <textarea style={{ ...campo, minHeight: alto, resize: "vertical", fontFamily: "inherit" }} maxLength={max} placeholder={ph} value={rep[k]} onChange={(e) => set(k, e.target.value)} />
  );
  const texto = (k, max, ph = "", fijo = false) => (
    <input style={{ ...campo, marginTop: 4, ...(fijo ? { background: "#f5f5f5", color: "#333" } : {}) }} maxLength={max} placeholder={ph} value={rep[k]} readOnly={fijo} onChange={(e) => set(k, e.target.value)} />
  );
  const hayAsignacion = ["cliente", "contacto", "obra", "ubicacion", "supervisor", "equipoId"].some(asignado);
  const numero = (k, ph = "") => <input style={{ ...campo, marginTop: 4 }} inputMode="decimal" placeholder={ph} value={rep[k]} onChange={(e) => set(k, soloNumero(e.target.value))} />;
  const malJornada = problemaJornada(inicioFijo, finFijo);
  const hora = (k) => <input type="time" style={{ ...campo, marginTop: 4 }} value={rep[k]} onChange={(e) => set(k, e.target.value)} />;
  // hora fija (no se puede cambiar): se ve como campo gris con candado
  const horaFija = (valor, vacio, id) => (
    <div id={id} style={{ ...campo, marginTop: 4, display: "flex", justifyContent: "space-between", alignItems: "center",
      background: malJornada ? "#fdecec" : "#f5f5f5", borderColor: malJornada ? "#c62828" : undefined, color: valor ? "#222" : "#999" }}>
      <span>{valor ? hora12(valor) : vacio}</span>
      <span aria-hidden="true" style={{ color: "#c62828", fontSize: 13 }}>🔒</span>
    </div>
  );
  const guardado = sesion.reporte;
  const guardadoActual = () => ({ ...guardado, operador: guardado.operador || sesion.nombre });

  return (
    <form onSubmit={guardar} style={tarjeta}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Reporte de operación</h3>
          <p style={{ color: "#777", fontSize: 14, margin: "4px 0 0" }}>
            {bloqueado ? "La oficina ya confirmó tu día; el reporte ya no se puede cambiar." : "Llénalo antes de irte. Puedes corregirlo hoy mientras la oficina no confirme tu día."}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#888", letterSpacing: 1 }}>FOLIO</div>
          {guardado?.folio ? (
            <div style={{ fontSize: 26, fontWeight: 900, color: "#c62828", fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{guardado.folio}</div>
          ) : (
            <div style={{ fontSize: 12, fontWeight: 700, color: "#999", maxWidth: 120 }}>Se asigna al guardar</div>
          )}
          {guardado?.guardadoEn && <div style={{ fontSize: 12, fontWeight: 700, color: "#1f8b4c" }}>Guardado a las {guardado.guardadoEn}</div>}
        </div>
      </div>

      <fieldset disabled={bloqueado || enviando} style={{ border: "none", padding: 0, margin: 0, minWidth: 0 }}>
        <Seccion>DATOS DE LA OBRA</Seccion>
        {hayAsignacion && <div style={{ fontSize: 12.5, color: "#1565c0", fontWeight: 700, marginTop: 10 }}>La oficina te asignó esta obra{asignado("equipoId") ? " y esta máquina" : ""}. Si algo está mal, avisa a la oficina.</div>}
        <Pregunta>
          <div style={dos}>
            <Campo texto="CLIENTE">{texto("cliente", 120, "", asignado("cliente"))}</Campo>
            <Campo texto="CONTACTO">{texto("contacto", 120, "", asignado("contacto"))}</Campo>
            <Campo texto="OBRA">{texto("obra", 150, "", asignado("obra"))}</Campo>
            <Campo texto="FECHA"><input style={{ ...campo, marginTop: 4, background: "#f5f5f5" }} value={sesion.fecha} readOnly /></Campo>
          </div>
          <div style={{ marginTop: 10 }}><Campo texto="UBICACIÓN DE LA OBRA">{texto("ubicacion", 200, "", asignado("ubicacion"))}</Campo></div>
        </Pregunta>

        <Seccion>DATOS DE LA MÁQUINA</Seccion>
        <Pregunta>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "8px 14px", fontSize: 14.5 }}>
            {[["EQUIPO", eq?.tipo], ["MARCA", eq?.marca], ["MODELO", eq?.modelo], ["SERIE", eq?.serie], ["OPERADOR", sesion.nombre]].map(([k, v]) => (
              <div key={k}><span style={etiqueta}>{k}</span><b>{v || "—"}</b></div>
            ))}
          </div>
        </Pregunta>

        <Seccion>JORNADA DE TRABAJO</Seccion>
        <Pregunta>
          <div style={dos}>
            <Campo texto="HORA DE INICIO DE LOS TRABAJOS">{horaFija(inicioFijo, "Marca tu entrada")}</Campo>
            <Campo texto="HORA FINAL DE LA JORNADA">{horaFija(finFijo, "Se llena al marcar tu salida", "campo-fin-jornada")}</Campo>
          </div>
          {!malJornada && <div style={{ marginTop: 8, color: "#888", fontSize: 12.5 }}>{rep.editadoEn ? "Horas corregidas por la oficina." : "Salen de tu entrada y salida del QR. Si están mal, avisa a la oficina con «Contactar a soporte por WhatsApp»."}</div>}
          {malJornada && <div style={{ marginTop: 8, color: "#c62828", fontWeight: 700, fontSize: 13 }}>{malJornada}</div>}
        </Pregunta>
        <Pregunta titulo="Tu hora de comida fue de 1:00 a 2:00 p. m. ¿Es correcto?">
          <SiNo valor={comidaOk} onCambio={(v) => {
            setComidaOk(v);
            setRes(null);
            if (v) setRep((r) => ({ ...r, ...COMIDA_NORMAL }));
            else setRep((r) => (r.comidaInicio === COMIDA_NORMAL.comidaInicio && r.comidaFin === COMIDA_NORMAL.comidaFin ? { ...r, comidaInicio: "", comidaFin: "" } : r));
          }} />
          {comidaOk === false && (
            <>
              <div style={{ fontSize: 13, color: "#777", margin: "12px 0 8px" }}>Pon a qué hora fue tu comida. Si no comiste, déjalo vacío.</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Campo texto="DE">{hora("comidaInicio")}</Campo>
                <Campo texto="A">{hora("comidaFin")}</Campo>
              </div>
            </>
          )}
        </Pregunta>
        <Pregunta>
          <div style={dos}>
            <Campo texto="TOTAL HORAS TRABAJADAS">{numero("horasTrabajadas", "ej. 8")}</Campo>
            <Campo texto="TIEMPO EXTRA TRABAJADO (HORAS)">{numero("tiempoExtra", "0")}</Campo>
          </div>
          {sugeridas && sugeridas !== rep.horasTrabajadas && !bloqueado && (
            <button type="button" onClick={() => set("horasTrabajadas", sugeridas)} style={{ display: "block", marginTop: 8, border: "none", background: "none", padding: 0, color: "#1565c0", fontWeight: 700, fontSize: 13.5, cursor: "pointer", textAlign: "left" }}>
              Según tu hora de inicio, final y comida: {sugeridas} h · usar
            </button>
          )}
        </Pregunta>
        <Pregunta titulo="¿El equipo estuvo fuera de servicio?">
          <SiNo valor={rep.fueraServicio} onCambio={(v) => set("fueraServicio", v)} />
          {rep.fueraServicio && (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
                {Object.entries(CAUSAS_FUERA).map(([k, t]) => (
                  <button key={k} type="button" onClick={() => set("causaFuera", rep.causaFuera === k ? "" : k)}
                    style={{ padding: "10px 14px", border: "2px solid " + (rep.causaFuera === k ? "#c62828" : "#d8d8d8"), background: rep.causaFuera === k ? "#c62828" : "#fff", color: rep.causaFuera === k ? "#fff" : "#444", fontWeight: 800, fontSize: 14, cursor: "pointer", borderRadius: 0 }}>
                    {t}
                  </button>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 160px) 1fr", gap: 10 }}>
                <Campo texto="TOTAL HORAS">{numero("horasFuera", "ej. 2")}</Campo>
                <Campo texto="¿QUÉ PASÓ?">{texto("motivoFuera", 300, "ej. fuga de aceite")}</Campo>
              </div>
            </>
          )}
        </Pregunta>

        <Seccion>HORÓMETRO DE LA MÁQUINA</Seccion>
        <Pregunta>
          <div style={dos}>
            <div>
              <Campo texto="HORÓMETRO INICIAL">{numero("horometroInicial", "ej. 5764.5")}</Campo>
              <FotoHorometro valor={archivos.fotoHoroInicial} onCambio={(v) => setArch("fotoHoroInicial", v)} deshabilitado={bloqueado} />
            </div>
            <div>
              <Campo texto="HORÓMETRO FINAL">{numero("horometroFinal", "ej. 5773")}</Campo>
              <FotoHorometro valor={archivos.fotoHoroFinal} onCambio={(v) => setArch("fotoHoroFinal", v)} deshabilitado={bloqueado} />
            </div>
          </div>
        </Pregunta>

        <Seccion>CARGA DE COMBUSTIBLE EN OBRA</Seccion>
        <Pregunta titulo="¿Hubo carga de diésel?">
          <SiNo valor={rep.diesel} onCambio={(v) => setRep((r) => ({ ...r, diesel: v, fechaDiesel: v && !r.fechaDiesel ? hoy : r.fechaDiesel }))} />
          {rep.diesel && (
            <div style={{ ...dos, marginTop: 12 }}>
              <Campo texto="CANTIDAD (LITROS)">{numero("litros", "ej. 120")}</Campo>
              <Campo texto="FECHA"><input type="date" style={{ ...campo, marginTop: 4 }} min={hace7} max={hoy} value={rep.fechaDiesel} onChange={(e) => set("fechaDiesel", e.target.value)} /></Campo>
              <Campo texto="HORA DE LA CARGA">{hora("horaDiesel")}</Campo>
              <Campo texto="HORÓMETRO A LA HORA DE LA CARGA">{numero("horometroDiesel")}</Campo>
              <Campo texto="¿QUIÉN TE LO CARGÓ?">{texto("cargoDiesel", 120, "Nombre")}</Campo>
            </div>
          )}
        </Pregunta>

        <Seccion>SERVICIO MECÁNICO EN CAMPO</Seccion>
        <Pregunta titulo="¿Hubo servicio mecánico?">
          <SiNo valor={rep.servicioMecanico} onCambio={(v) => set("servicioMecanico", v)} />
          {rep.servicioMecanico && (
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <Campo texto="FALLA REPORTADA">{area("fallaReportada", 600, "¿Qué falló?", 64)}</Campo>
              <Campo texto="SOLUCIÓN ADAPTADA">{area("solucion", 600, "¿Qué se hizo?", 64)}</Campo>
              <Campo texto="¿QUIÉN LO HIZO?">{texto("realizoServicio", 120, "Nombre del mecánico o técnico")}</Campo>
            </div>
          )}
        </Pregunta>

        <Seccion>REFACCIONES Y MATERIALES UTILIZADOS</Seccion>
        <Pregunta>{area("refacciones", 1000, "ej. 1 manguera hidráulica 1/2, 4 L de aceite")}</Pregunta>

        <Seccion>TRABAJOS REALIZADOS</Seccion>
        <Pregunta>{area("trabajos", 1500, "¿Qué hiciste y cuánto avanzaste? ej. se acomodaron 40 tarimas en el nivel 3", 96)}</Pregunta>

        <Seccion>OBSERVACIONES</Seccion>
        <Pregunta>{area("observaciones", 1500, "Algo que la oficina deba saber")}</Pregunta>

        <Seccion>FIRMAS</Seccion>
        <Pregunta titulo={"Operador · " + sesion.nombre}>
          <FirmaEnLinea valor={archivos.firmaOperador} onCambio={(v) => setArch("firmaOperador", v)} onPendiente={pendiente("firmaOperador")} deshabilitado={bloqueado} />
        </Pregunta>
        <Pregunta titulo="Supervisor de la obra (cliente)">
          {texto("encargado", 120, "Nombre del supervisor", asignado("supervisor"))}
          <div style={{ marginTop: 10 }}><FirmaEnLinea valor={archivos.firmaSupervisor} onCambio={(v) => setArch("firmaSupervisor", v)} onPendiente={pendiente("firmaSupervisor")} deshabilitado={bloqueado} /></div>
        </Pregunta>
        <Pregunta titulo="Cliente o su representante">
          {texto("nombreCliente", 120, "Nombre")}
          <div style={{ marginTop: 10 }}><FirmaEnLinea valor={archivos.firmaCliente} onCambio={(v) => setArch("firmaCliente", v)} onPendiente={pendiente("firmaCliente")} deshabilitado={bloqueado} /></div>
          <p style={{ fontSize: 11, color: "#888", lineHeight: 1.45, margin: "10px 0 0" }}>
            Bajo protesta de decir la verdad, manifestamos que los trabajos realizados conforme al contrato establecido u orden de compra y no teniendo nada que reclamar, nos comprometemos a pagar el importe convenido a Maquinaria Soporte y Logística SA de CV por los trabajos que se reciben de conformidad y apegados a dicho contrato u orden de compra.
          </p>
        </Pregunta>

        {!bloqueado && (
          <button type="submit" style={{ ...botonGrande, background: "#111", color: "#fff", marginTop: 6, opacity: enviando ? 0.6 : 1 }}>
            {enviando ? "Guardando…" : guardado ? "Guardar cambios del reporte" : "Guardar reporte"}
          </button>
        )}
      </fieldset>

      {res && (res.ok ? (
        <div style={{ marginTop: 14, padding: "14px 16px", background: "#eaf7ef", borderLeft: "5px solid #1f8b4c", fontWeight: 800, color: "#1b6e3d" }}>✓ Reporte guardado · {res.hora}</div>
      ) : (
        <div style={{ marginTop: 14, padding: "14px 16px", background: "#fdecec", borderLeft: "5px solid #c62828", color: "#a32020", fontWeight: 700 }}>{res.error}</div>
      ))}

      {guardado && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 12 }}>
          <button type="button" disabled={!!pdfOcupado} onClick={descargarPdf}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "15px 16px", background: "#fff", color: "#111", border: "2px solid #111", borderRadius: 0, fontWeight: 800, fontSize: 16, cursor: "pointer", fontFamily: "inherit", opacity: pdfOcupado ? 0.6 : 1 }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>
            {pdfOcupado === "descargar" ? "Preparando PDF…" : "Descargar PDF"}
          </button>
          <button type="button" disabled={!!pdfOcupado} onClick={enviarPdf}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "15px 16px", background: "#25d366", color: "#fff", border: "2px solid #25d366", borderRadius: 0, fontWeight: 800, fontSize: 16, cursor: "pointer", fontFamily: "inherit", opacity: pdfOcupado ? 0.6 : 1 }}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="#fff" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.12c-.25.69-1.43 1.32-1.99 1.4-.51.08-1.15.11-1.86-.12-.43-.14-.98-.32-1.69-.62-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37h.57c.18.01.43-.07.67.51.25.59.84 2.05.91 2.2.07.15.12.32.02.52-.1.2-.15.32-.3.49-.15.17-.31.39-.45.52-.15.15-.3.31-.13.6.17.3.77 1.27 1.65 2.06 1.13 1.01 2.09 1.32 2.38 1.47.3.15.47.12.64-.07.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.35.07.12.07.71-.18 1.4z" /></svg>
            {pdfOcupado === "enviar" ? "Preparando PDF…" : "Enviar PDF por WhatsApp"}
          </button>
        </div>
      )}
      {aviso && <div style={{ marginTop: 10, fontSize: 13.5, color: "#555", lineHeight: 1.45 }}>{aviso}</div>}
    </form>
  );
}

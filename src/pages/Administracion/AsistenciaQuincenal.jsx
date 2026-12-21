// Pestaña "Quincenal" de Asistencias: el personal de oficina, del 1 al 15 y del 16 a fin de mes.
// Usa los mismos datos que la lista semanal (tabla "asistencias", una fila por semana):
// cada día de la quincena se guarda en la semana a la que pertenece, así el Historial y los
// reportes cuentan igual, y si alguien cambia de Operativo a Oficina no se pierde nada.
import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { registrarActividad } from "../../utils/actividad";
import { DIA_DESCANSO, lunesDeLaSemana, numeroDeSemana, formatoCorto } from "../../utils/semanas";
import { descargarExcelBonito } from "../../utils/exportExcel";
import { descargarAsistenciaPDF } from "../../utils/asistenciaPDF";
import EnviarCorreoModal from "../../components/EnviarCorreoModal";

const DIAS_CORTOS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIAS_LARGOS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DIA_VACIO = { estado: "", entrada: "", salida: "", observaciones: "" };

const pad2 = (n) => String(n).padStart(2, "0");
const quincenaDe = (f) => ({ anio: f.getFullYear(), mes: f.getMonth(), mitad: f.getDate() <= 15 ? 1 : 2 });
const diasDe = ({ anio, mes, mitad }) => {
  const ultimo = new Date(anio, mes + 1, 0).getDate();
  const [de, a] = mitad === 1 ? [1, 15] : [16, ultimo];
  return Array.from({ length: a - de + 1 }, (_, k) => new Date(anio, mes, de + k));
};
// dónde se guarda cada fecha: la semana (misma clave que la lista semanal) y el día de esa semana
const claveDe = (f) => { const l = lunesDeLaSemana(f); return `${l.getFullYear()}-S${numeroDeSemana(l)}`; };
const indiceDe = (f) => (f.getDay() + 6) % 7;

export default function AsistenciaQuincenal({ colaboradores = [], registros, setRegistros }) {
  const [q, setQ] = useState(() => quincenaDe(new Date()));
  const [correo, setCorreo] = useState(false);
  const fechas = diasDe(q);
  const hoy = new Date();
  const esHoy = (f) => f.toDateString() === hoy.toDateString();

  const titulo = `${q.mitad === 1 ? "1ª" : "2ª"} quincena de ${MESES[q.mes]} ${q.anio}`;
  const rango = `del ${formatoCorto(fechas[0])} al ${formatoCorto(fechas[fechas.length - 1])}`;
  const nombreArchivo = `A-QUINCENA${q.mitad}-${pad2(q.mes + 1)}${q.anio}`;

  const mover = (delta) => setQ((x) => {
    let { anio, mes, mitad } = x;
    mitad += delta;
    if (mitad > 2) { mitad = 1; mes += 1; }
    if (mitad < 1) { mitad = 2; mes -= 1; }
    if (mes > 11) { mes = 0; anio += 1; }
    if (mes < 0) { mes = 11; anio -= 1; }
    return { anio, mes, mitad };
  });

  const dia = (id, f) => registros?.[claveDe(f)]?.[id]?.[indiceDe(f)] || DIA_VACIO;

  // Igual que la lista semanal: parte de lo más nuevo en la base para no pisar cambios de otros
  const escribir = async (f, id, cambios) => {
    const clave = claveDe(f), i = indiceDe(f);
    const mutar = (sem) => {
      if (!sem[id]) sem[id] = {};
      sem[id][i] = { ...DIA_VACIO, ...(sem[id][i] || {}), ...cambios };
      return sem;
    };
    setRegistros((prev) => ({ ...prev, [clave]: mutar(JSON.parse(JSON.stringify(prev[clave] || {}))) }));
    try {
      const { data: fila, error: e1 } = await supabase.from("asistencias").select("data").eq("id", clave).maybeSingle();
      if (e1) throw e1;
      const semana = mutar(JSON.parse(JSON.stringify(fila?.data || {})));
      const { error } = await supabase.from("asistencias").upsert({ id: clave, data: semana, updated_at: new Date().toISOString() });
      if (error) throw error;
      registrarActividad("asistencias", "agregar", { quincena: titulo }, clave);
      setRegistros((prev) => ({ ...prev, [clave]: semana }));
    } catch (err) {
      alert("No se pudo guardar la asistencia: " + (err.message || err));
    }
  };

  // un clic: asistió · dos: falta · tres: vacío
  const ciclar = (id, f) => {
    const actual = dia(id, f);
    const nuevo = actual.estado === "" ? "A" : actual.estado === "A" ? "F" : "";
    const cambios = { estado: nuevo };
    if (nuevo === "A" && !actual.entrada && !actual.salida && indiceDe(f) !== DIA_DESCANSO) {
      cambios.entrada = "08:00";
      cambios.salida = "18:00";
    }
    escribir(f, id, cambios);
  };

  const resumen = (id) => {
    let asistencias = 0, faltas = 0;
    fechas.forEach((f) => {
      const d = dia(id, f);
      if (d.estado === "A") asistencias++;
      if (d.estado === "F" && indiceDe(f) !== DIA_DESCANSO) faltas++;
    });
    return { asistencias, faltas };
  };

  const activos = colaboradores.filter((c) => !c.baja);

  const descargarExcel = () => {
    const filas = [];
    activos.forEach((c) => fechas.forEach((f) => {
      const d = dia(c.id, f);
      filas.push([c.nombre, c.puesto || "", DIAS_LARGOS[indiceDe(f)], formatoCorto(f), d.estado === "A" ? "Asistió" : d.estado === "F" ? "Falta" : "", d.entrada || "", d.salida || "", d.observaciones || ""]);
    }));
    descargarExcelBonito({
      titulo: "Lista de Asistencia · Quincenal",
      subtitulo: `${titulo} · ${rango}`,
      columnas: ["Colaborador", "Puesto", "Día", "Fecha", "Estado", "Entrada", "Salida", "Observaciones"],
      filas,
      nombreArchivo,
    });
  };

  const pdf = (descargar) => descargarAsistenciaPDF({
    titulo: "Lista de Asistencia · Quincenal",
    subtitulo: `${titulo} · ${rango}`,
    mes: MESES[q.mes],
    semana: q.mitad === 1 ? "1 al 15" : `16 al ${fechas[fechas.length - 1].getDate()}`,
    etiqueta: "QUINCENA:",
    nombreArchivo,
    descargar,
    tarjetas: activos.map((c) => ({
      nombre: c.nombre,
      puesto: c.puesto,
      dias: fechas.map((f) => ({ dia: DIAS_LARGOS[indiceDe(f)], fecha: `${pad2(f.getDate())}/${pad2(f.getMonth() + 1)}/${f.getFullYear()}`, estado: dia(c.id, f).estado, descanso: indiceDe(f) === DIA_DESCANSO })),
      obs: fechas.map((f) => dia(c.id, f).observaciones).filter(Boolean).join(" · "),
    })),
  });

  const celda = (c, f) => {
    const d = dia(c.id, f);
    const domingo = indiceDe(f) === DIA_DESCANSO;
    const fondo = d.estado === "A" ? "#2e7d32" : d.estado === "F" ? "#c62828" : domingo ? "#eef2f7" : "#f1f1f1";
    const texto = d.estado === "A" ? "✓" : d.estado === "F" ? "F" : domingo ? "D" : "—";
    return (
      <td key={f.getDate()} style={{ padding: "6px 2px", textAlign: "center", borderBottom: "1px solid #eee", background: esHoy(f) ? "#fff8e1" : undefined }}>
        <button
          type="button"
          title={`${DIAS_LARGOS[indiceDe(f)]} ${formatoCorto(f)} · clic: asistió / falta / vacío`}
          onClick={() => ciclar(c.id, f)}
          style={{ width: 30, height: 30, borderRadius: "50%", border: "none", cursor: "pointer", background: fondo, color: d.estado ? "#fff" : domingo ? "#4a6fa5" : "#999", fontWeight: 800, fontSize: 13, fontFamily: "inherit" }}
        >
          {texto}
        </button>
      </td>
    );
  };

  return (
    <div className="panel">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginBottom: 6, flexWrap: "wrap" }}>
        <button type="button" className="btn-sys btn-pdf" style={{ padding: "6px 14px" }} onClick={() => mover(-1)} aria-label="Quincena anterior">←</button>
        <h2 style={{ margin: 0, fontFamily: "'Space Mono',monospace", letterSpacing: ".08em", color: "var(--acento)", textAlign: "center" }}>
          {q.mitad === 1 ? "1ª" : "2ª"} QUINCENA · {MESES[q.mes].toUpperCase()} {q.anio}
        </h2>
        <button type="button" className="btn-sys btn-pdf" style={{ padding: "6px 14px" }} onClick={() => mover(1)} aria-label="Quincena siguiente">→</button>
      </div>
      <p style={{ textAlign: "center", color: "#888", margin: "0 0 14px", fontSize: 13.5 }}>Personal de oficina · {rango}</p>

      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginBottom: 16 }}>
        <button type="button" className="btn-sys" style={{ padding: "8px 16px" }} onClick={() => setQ(quincenaDe(new Date()))}>Quincena actual</button>
        <button type="button" className="btn-sys btn-excel" style={{ padding: "8px 16px" }} onClick={descargarExcel} disabled={!activos.length}>Excel</button>
        <button type="button" className="btn-sys btn-pdf" style={{ padding: "8px 16px" }} onClick={() => pdf(true)} disabled={!activos.length}>PDF</button>
        <button type="button" className="btn-sys btn-word" style={{ padding: "8px 16px" }} onClick={() => setCorreo(true)} disabled={!activos.length}>✉ Enviar por correo</button>
      </div>
      <p style={{ textAlign: "center", color: "#aaa", margin: "0 0 14px", fontSize: 12.5 }}>Un clic marca asistencia, dos marcan falta, tres limpian la celda · Domingo de descanso</p>

      {!activos.length ? (
        <div style={{ textAlign: "center", padding: "50px 20px", color: "#aaa", border: "2px dashed #eee" }}>
          No hay personal de oficina. Usa "Agregar colaborador" y elige <b>Oficina · quincenal</b>, o cámbiale el tipo a alguien desde "Colaboradores".
        </div>
      ) : (
        <div style={{ overflowX: "auto", border: "1px solid #eee" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 220 + fechas.length * 38 }}>
            <thead>
              <tr style={{ background: "var(--acento)", color: "#fff" }}>
                <th style={{ textAlign: "left", padding: "10px 12px", fontSize: 13, position: "sticky", left: 0, background: "var(--acento)" }}>COLABORADOR</th>
                {fechas.map((f) => (
                  <th key={f.getDate()} style={{ padding: "6px 2px", fontSize: 11, fontWeight: 700, background: indiceDe(f) === DIA_DESCANSO ? "rgba(0,0,0,.25)" : undefined }}>
                    {DIAS_CORTOS[indiceDe(f)]}<br /><span style={{ fontSize: 10, opacity: .8 }}>{f.getDate()}</span>
                  </th>
                ))}
                <th style={{ padding: "6px 8px", fontSize: 12, background: "#111" }}>RESUMEN</th>
              </tr>
            </thead>
            <tbody>
              {activos.map((c) => {
                const r = resumen(c.id);
                return (
                  <tr key={c.id}>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #eee", position: "sticky", left: 0, background: "#fff", minWidth: 170 }}>
                      <b style={{ fontFamily: "'Space Mono',monospace", fontSize: 13 }}>{c.nombre}</b><br />
                      <small style={{ color: "#999" }}>{c.puesto}</small>
                    </td>
                    {fechas.map((f) => celda(c, f))}
                    <td style={{ padding: "6px 8px", borderBottom: "1px solid #eee", whiteSpace: "nowrap", fontSize: 12, fontWeight: 700 }}>
                      <div style={{ color: "#2e7d32" }}>{r.asistencias} asist.</div>
                      <div style={{ color: "#c62828" }}>{r.faltas} faltas</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {correo && (
        <EnviarCorreoModal
          titulo="Enviar asistencias por correo"
          archivo={nombreArchivo}
          generarPDF={() => pdf(false)}
          asuntoInicial={`Asistencias · ${titulo}`}
          mensajeInicial={`Buen día,\n\nAdjunto la lista de asistencia del personal de oficina, ${titulo} (${rango}).\n\nSaludos.`}
          claveCorreo="asistencias_correo"
          onClose={() => setCorreo(false)}
        />
      )}
    </div>
  );
}

import { useState } from "react";
import { hojaFirmasAsistenciaPDF, extraDelDia, periodoTexto, HORARIO_BASE } from "../../utils/hojaFirmasAsistencia";

/*
 * Ventana para sacar la hoja semanal de asistencia PARA FIRMAR (PDF carta horizontal).
 * El No. de nómina, el nombre como va en la nómina (apellidos primero) y el horario de cada
 * quien se guardan en su ficha para la próxima semana.
 */

const horaOk = (h) => /^\d{1,2}:\d{2}$/.test(String(h || "").trim());
const campo = { width: "100%", boxSizing: "border-box", padding: "6px 7px", border: "1px solid #bbb", borderRadius: 0, fontSize: 13.5, fontFamily: "inherit" };
const th = { textAlign: "left", fontSize: 11.5, color: "#555", fontWeight: 700, padding: "6px 5px", borderBottom: "2px solid #111", whiteSpace: "nowrap" };
const td = { padding: "5px", borderBottom: "1px solid #eee", verticalAlign: "middle" };

const inicial = (c) => ({
  id: c.id,
  incluir: true,
  numNomina: c.numNomina || "",
  nombre: c.nombreNomina || (c.nombre || "").toUpperCase(),
  puesto: c.puesto || "",
  entrada: c.horarioFirma?.entrada || HORARIO_BASE.entrada,
  salida: c.horarioFirma?.salida || HORARIO_BASE.salida,
  salidaSabado: c.horarioFirma?.salidaSabado || HORARIO_BASE.salidaSabado,
});

// lista: los que salen en la hoja (personal operativo) · colaboradores: todos (para guardar)
export default function HojaFirmasModal({ lista, colaboradores, guardarColaboradores, lunes, semana, onCerrar }) {
  const activos = (lista || colaboradores).filter((c) => !c.baja);
  const [filas, setFilas] = useState(() =>
    activos.map(inicial).sort((a, b) => (parseInt(a.numNomina, 10) || 9999) - (parseInt(b.numNomina, 10) || 9999) || a.nombre.localeCompare(b.nombre))
  );
  const [error, setError] = useState("");
  const cambiar = (id, k, v) => setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, [k]: v } : f)));

  const generar = () => {
    const elegidas = filas.filter((f) => f.incluir);
    if (!elegidas.length) return setError("Marca al menos a un trabajador.");
    const mal = elegidas.find((f) => !horaOk(f.entrada) || !horaOk(f.salida) || !horaOk(f.salidaSabado));
    if (mal) return setError(`Revisa el horario de ${mal.nombre}: escríbelo como 08:00.`);
    const min = (h) => { const [x, y] = h.trim().split(":").map(Number); return x * 60 + y; };
    const alReves = elegidas.find((f) => min(f.salida) <= min(f.entrada) || min(f.salidaSabado) <= min(f.entrada));
    if (alReves) return setError(`Revisa el horario de ${alReves.nombre}: la salida debe ser después de la entrada.`);
    setError("");
    // guarda en la ficha lo que cambió, para la próxima semana
    const porId = Object.fromEntries(filas.map((f) => [f.id, f]));
    let cambio = false;
    const nuevos = colaboradores.map((c) => {
      const f = porId[c.id];
      if (!f) return c;
      const h = { entrada: f.entrada.trim(), salida: f.salida.trim(), salidaSabado: f.salidaSabado.trim() };
      const nombreNomina = f.nombre.trim().toUpperCase();
      if (c.numNomina === f.numNomina.trim() && (c.nombreNomina || "") === nombreNomina && JSON.stringify(c.horarioFirma || HORARIO_BASE) === JSON.stringify(h)) return c;
      cambio = true;
      return { ...c, numNomina: f.numNomina.trim(), nombreNomina, horarioFirma: h };
    });
    if (cambio) guardarColaboradores(nuevos);
    hojaFirmasAsistenciaPDF({
      lunes, semana,
      trabajadores: elegidas.map((f) => ({ numNomina: f.numNomina.trim(), nombre: f.nombre.trim(), puesto: f.puesto, entrada: f.entrada.trim(), salida: f.salida.trim(), salidaSabado: f.salidaSabado.trim() })),
    });
  };

  return (
    <div onClick={onCerrar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", padding: "26px 28px", width: "100%", maxWidth: 980, maxHeight: "92vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>Hoja de asistencia para firmar · Semana {semana}</h3>
            <p style={{ color: "#777", margin: "4px 0 0", fontSize: 13.5 }}>{periodoTexto(lunes).charAt(0) + periodoTexto(lunes).slice(1).toLowerCase()}. Se imprime y cada trabajador firma el día que vino.</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ border: "none", background: "none", fontSize: 24, cursor: "pointer", lineHeight: 1 }}>×</button>
        </div>
        <p style={{ fontSize: 12.5, color: "#666", margin: "12px 0 8px" }}>
          El <b>No. de nómina</b>, el <b>nombre como va en la nómina</b> (apellidos primero) y el <b>horario</b> se guardan en la ficha de cada quien.
          T.E. = lo que pase de 8 horas entre semana; sábado y domingo van en 0.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
            <thead>
              <tr>
                <th style={th}>Sale</th><th style={{ ...th, width: 70 }}>No. nómina</th><th style={th}>Nombre (apellidos primero)</th><th style={th}>Puesto</th>
                <th style={{ ...th, width: 74 }}>Entrada</th><th style={{ ...th, width: 74 }}>Salida L-V</th><th style={{ ...th, width: 74 }}>Salida sáb.</th><th style={{ ...th, width: 54 }}>T.E./día</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} style={{ opacity: f.incluir ? 1 : 0.45 }}>
                  <td style={td}><input type="checkbox" checked={f.incluir} onChange={(e) => cambiar(f.id, "incluir", e.target.checked)} style={{ width: 17, height: 17 }} /></td>
                  <td style={td}><input style={campo} inputMode="numeric" value={f.numNomina} onChange={(e) => cambiar(f.id, "numNomina", e.target.value)} /></td>
                  <td style={td}><input style={campo} value={f.nombre} onChange={(e) => cambiar(f.id, "nombre", e.target.value.toUpperCase())} /></td>
                  <td style={{ ...td, fontSize: 12.5, color: "#444" }}>{f.puesto ? f.puesto.toUpperCase() : <span style={{ color: "#c62828" }}>Sin puesto</span>}</td>
                  <td style={td}><input style={campo} value={f.entrada} onChange={(e) => cambiar(f.id, "entrada", e.target.value)} placeholder="08:00" /></td>
                  <td style={td}><input style={campo} value={f.salida} onChange={(e) => cambiar(f.id, "salida", e.target.value)} placeholder="18:00" /></td>
                  <td style={td}><input style={campo} value={f.salidaSabado} onChange={(e) => cambiar(f.id, "salidaSabado", e.target.value)} placeholder="13:00" /></td>
                  <td style={{ ...td, textAlign: "center", fontWeight: 700 }}>{horaOk(f.entrada) && horaOk(f.salida) ? extraDelDia(f.entrada, f.salida) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && <p style={{ color: "#c62828", fontWeight: 600, margin: "10px 0 0" }}>{error}</p>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button type="button" className="btn-sys" onClick={onCerrar} style={{ padding: "10px 18px" }}>Cancelar</button>
          <button type="button" className="btn-sys btn-pdf" onClick={generar} style={{ padding: "10px 22px", fontWeight: 700 }}>Descargar PDF para firmar</button>
        </div>
      </div>
    </div>
  );
}

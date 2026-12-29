// Asistencia automática (ej. Jonatan): todos los días (L-S, 8:10 AM Cancún) se llena el día de hoy
// —y los días vacíos de la semana hasta hoy— de quien la tenga activada en su ficha.
// Lo mismo hace la vista semanal al abrirla; aquí es para que quede aunque nadie la abra.
import { llenarSemanaAuto, isoLocal } from "../../src/utils/asistenciaAuto.js";
import { lunesDeLaSemana, numeroDeSemana } from "../../src/utils/semanas.js";

export async function llenarAsistenciaAuto(d, ahora = new Date()) {
  const hoyISO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Cancun" }).format(ahora);
  const [y, m, dia] = hoyISO.split("-").map(Number);
  const lunes = lunesDeLaSemana(new Date(y, m - 1, dia));
  const clave = `${lunes.getFullYear()}-S${numeroDeSemana(lunes)}`; // igual que la vista semanal
  const fechasISO = Array.from({ length: 7 }, (_, i) => { const f = new Date(lunes); f.setDate(f.getDate() + i); return isoLocal(f); });
  const autos = (await d.db.filas("colaboradores")).filter((c) => c.asistenciaAuto && !c.baja);
  if (!autos.length) return { ok: true, clave, colaboradores: 0, llenados: 0 };
  const fila = (await d.db.fila("asistencias", clave)) || {};
  const semana = { ...fila };
  delete semana.id;
  const r = llenarSemanaAuto(semana, autos, fechasISO, hoyISO);
  if (r.cambios) await d.db.guardarFila("asistencias", clave, r.semana);
  return { ok: true, clave, colaboradores: autos.length, llenados: r.cambios };
}

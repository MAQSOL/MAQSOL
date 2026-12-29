// Asistencia AUTOMÁTICA (ej. Jonatan): a quien la tenga activada en su ficha se le registra sola:
// lunes a viernes de 8:00 a 6:00 PM, sábado de 8:00 a 1:00 PM, comida de 1:00 a 2:00 PM. El domingo no.
// Solo se llenan los días VACÍOS (que nadie ha tocado) desde la semana en que se activó y hasta hoy;
// si la oficina cambia un día (falta, otra hora, extras), se respeta. Las horas extras siempre van a mano.
// Lo usan la vista semanal de Asistencias (al abrir la semana) y el servidor (todos los días a las 8 AM).

export const HORARIO_AUTO = { entrada: "08:00", salida: "18:00", salidaSabado: "13:00", comidaInicio: "13:00", comidaFin: "14:00" };

// fecha AAAA-MM-DD de un Date (con la hora local)
export const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// cómo queda el día i (0 lunes … 6 domingo); null el domingo
export function diaAuto(auto, i) {
  if (i === 6) return null;
  const h = { ...HORARIO_AUTO, ...(auto || {}) };
  return { estado: "A", entrada: h.entrada, salida: i === 5 ? h.salidaSabado : h.salida, comidaInicio: h.comidaInicio, comidaFin: h.comidaFin, observaciones: "", auto: true };
}

// ¿el día está vacío y nadie lo ha tocado?
export const diaSinTocar = (d) => !d || (!d.editado && !d.estado && !d.entrada && !d.salida && !d.observaciones);

/**
 * Llena la semana con los colaboradores automáticos.
 * semana: { [idColaborador]: { [i]: día } } · fechasISO: las 7 fechas (lunes a domingo) · hoyISO: hoy
 * Regresa { semana (copia), cambios (cuántos días se llenaron) }.
 */
export function llenarSemanaAuto(semana, colaboradores, fechasISO, hoyISO) {
  const s = JSON.parse(JSON.stringify(semana || {}));
  let cambios = 0;
  for (const c of colaboradores || []) {
    const auto = c?.asistenciaAuto;
    if (!auto || c.baja || !c.id) continue;
    for (let i = 0; i < 7; i++) {
      const f = fechasISO[i];
      if (!f || f > hoyISO || (auto.desde && f < auto.desde)) continue;
      const nuevo = diaAuto(auto, i);
      if (!nuevo || !diaSinTocar(s[c.id]?.[i])) continue;
      if (!s[c.id]) s[c.id] = {};
      s[c.id][i] = nuevo;
      cambios++;
    }
  }
  return { semana: s, cambios };
}

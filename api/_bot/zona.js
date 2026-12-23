// Zona horaria de cada trabajador: la del celular (la manda la app "Soy operador" y se guarda en
// whatsapp_bot "zona:<colaborador>"). Así quien trabaja en otro estado registra SU hora: si en Cancún
// son las 8:00, en el centro del país son las 7:00. La hora la pone el servidor (no el reloj del
// celular, que se puede mover); del celular solo se toma en qué zona está.
export const ZONA_BASE = "America/Cancun";

// zonas de México (las de otro país no se aceptan: se queda con la de Cancún)
const ZONAS_MX = new Set([
  "America/Cancun", "America/Merida", "America/Mexico_City", "America/Monterrey", "America/Matamoros",
  "America/Bahia_Banderas", "America/Chihuahua", "America/Ciudad_Juarez", "America/Ojinaga",
  "America/Mazatlan", "America/Hermosillo", "America/Tijuana",
]);
export const zonaValida = (z) => (ZONAS_MX.has(String(z || "")) ? String(z) : "");

// fecha (AAAA-MM-DD) y hora (HH:MM) de un momento en una zona
export function enZona(fecha, zona) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zonaValida(zona) || ZONA_BASE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(fecha).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
export const horaEn = (zona, fecha = new Date()) => enZona(fecha, zona).hora;

// "hora del centro", "hora del Pacífico"… para los avisos (Cancún no se dice)
export function nombreZona(zona) {
  const z = zonaValida(zona);
  if (!z || z === ZONA_BASE) return "";
  const minutos = (() => {
    const f = new Date(), a = enZona(f, z), b = enZona(f, ZONA_BASE);
    const m = (h) => +h.slice(0, 2) * 60 + +h.slice(3);
    return (m(a.hora) - m(b.hora) + (a.fecha === b.fecha ? 0 : a.fecha < b.fecha ? -1440 : 1440));
  })();
  if (minutos === -60) return "hora del centro";
  if (minutos === -120) return "hora del Pacífico";
  if (minutos <= -180) return "hora del noroeste";
  return "hora local";
}

// Horas en formato de 12 horas para mostrar: "18:01" → "6:01 PM", "08:09" → "8:09 AM".
// Lo que no parezca hora (vacío, "—", textos) se regresa tal cual.
export function hora12(t) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(t ?? "").trim());
  if (!m) return t;
  const h = Number(m[1]);
  if (h > 23) return t;
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

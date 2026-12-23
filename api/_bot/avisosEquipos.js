// Avisos de equipos al grupo de los jefes (Telegram):
// - cada mantenimiento que se registra o se cambia en Equipos internos (api/avisar-jefes.js)
// - una vez al día (8 a. m. de Cancún, vercel.json → crons): rentas que ya van a vencer y
//   mantenimientos próximos de los equipos internos (api/telegram.js?avisar=equipos)

// los textos usan *negritas*: se quitan los signos que rompen el formato de Telegram
const corto = (t, max) => String(t || "").replace(/[*_`[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
export const fFecha = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};
export const hoyCancun = (ahora = new Date()) => ahora.toLocaleDateString("en-CA", { timeZone: "America/Cancun" }); // AAAA-MM-DD
export const diasEntre = (desde, hasta) => Math.round((Date.parse(hasta + "T00:00:00Z") - Date.parse(desde + "T00:00:00Z")) / 86400000);
const nombreEquipo = (e) => corto([e.tipo, e.marca, e.modelo].filter(Boolean).join(" "), 80) || "Equipo";
const conSerie = (e) => `🚜 *${nombreEquipo(e)}*${e.serie ? " · Serie " + corto(e.serie, 40) : ""}`;

// ---- mantenimiento registrado / actualizado ----
export function textoMantto(eq, m, nuevo) {
  const l = [`🔧 *MANTENIMIENTO ${nuevo ? "REGISTRADO" : "ACTUALIZADO"}*`, conSerie(eq)];
  l.push(`📅 ${fFecha(m.fecha) || "Sin fecha"} · ${corto(m.tipoMantto, 30) || "Mantenimiento"}${m.horometro ? ` · ⏱ ${corto(m.horometro, 20)} h` : ""}`);
  if (m.descripcion) l.push(`📝 ${corto(m.descripcion, 400)}`);
  String(m.aceiteDetalle || "").split("\n").map((x) => corto(x, 120)).filter(Boolean).forEach((x) => l.push(`🛢 ${x}`));
  if (m.grasaDetalle) l.push(`🧈 Grasa: ${corto(m.grasaDetalle, 120)}`);
  const lista = eq.filtros || [];
  const filtros = [
    ...(m.filtrosUsados || []).map((id) => lista.find((f) => f.id === id)).filter(Boolean),
    ...(m.filtrosManuales || []).filter((f) => f.tipo || f.marca || f.parte)
  ].map((f) => corto([f.tipo, f.marca, f.parte].filter(Boolean).join(" "), 60));
  if (filtros.length) l.push(`🔩 Filtros: ${filtros.join(" · ")}`);
  String(m.insumos || "").split("\n").map((x) => corto(x, 120)).filter(Boolean).forEach((x) => l.push(`🧴 ${x}`));
  if (m.observaciones) l.push(`💬 ${corto(m.observaciones, 300)}`);
  const quien = [m.realizadoPor && `👷 Realizó: ${corto(m.realizadoPor, 60)}`, m.autorizadoPor && `✅ Autorizó: ${corto(m.autorizadoPor, 60)}`].filter(Boolean);
  if (quien.length) l.push(quien.join("\n"));
  if (m.lugarRealizado) l.push(`📍 ${corto(m.lugarRealizado, 80)}`);
  if (m.proximoMantto) l.push(`📆 Próximo mantenimiento: *${fFecha(m.proximoMantto)}*`);
  return l.join("\n");
}

// ---- aviso diario ----
// rentas: 3, 2 y 1 días antes, el día que vence y un último aviso al día siguiente
// mantenimientos: 7, 3 y 1 días antes, el día y un último aviso al día siguiente
const cuandoVence = (d) => d === 0 ? "vence *HOY*" : d === 1 ? "vence *mañana*" : d < 0 ? "*venció ayer*" : `vence en *${d} días*`;
const cuandoMantto = (d) => d === 0 ? "le toca *HOY*" : d === 1 ? "le toca *mañana*" : d < 0 ? "*se pasó ayer*" : `le toca en *${d} días*`;

export function textoAvisosEquipos({ rentas = [], equipos = [], hoy }) {
  const porVencer = rentas
    .filter((a) => !a.finalizado && /^\d{4}-\d{2}-\d{2}/.test(a.fechaFin || ""))
    .map((a) => ({ a, d: diasEntre(hoy, a.fechaFin.slice(0, 10)) }))
    .filter(({ d }) => d >= -1 && d <= 3)
    .sort((x, y) => x.d - y.d);
  const manttos = equipos
    .filter((e) => /^\d{4}-\d{2}-\d{2}/.test(e.proximoMantto || ""))
    .map((e) => ({ e, d: diasEntre(hoy, e.proximoMantto.slice(0, 10)) }))
    .filter(({ d }) => [-1, 0, 1, 3, 7].includes(d))
    .sort((x, y) => x.d - y.d);
  if (!porVencer.length && !manttos.length) return "";
  const partes = [`📋 *Avisos de equipos* · ${fFecha(hoy)}`];
  for (const { a, d } of porVencer) {
    partes.push([
      d < 0 ? "🔴 *Esta renta ya venció*" : "⚠️ *Esta renta ya vencerá*",
      `${cuandoVence(d)} (${fFecha(a.fechaFin)})`,
      conSerie(a),
      a.cliente ? `👤 ${corto(a.cliente, 80)}` : "",
      a.obra ? `📍 ${corto(a.obra, 80)}` : ""
    ].filter(Boolean).join("\n"));
  }
  for (const { e, d } of manttos) {
    partes.push([
      d < 0 ? "🔴 *Mantenimiento atrasado*" : "🔧 *Mantenimiento próximo*",
      `${cuandoMantto(d)} (${fFecha(e.proximoMantto)})`,
      conSerie(e),
      e.operador ? `👷 ${corto(e.operador, 60)}` : ""
    ].filter(Boolean).join("\n"));
  }
  return partes.join("\n\n");
}

// Telegram acepta máximo 4096 letras por mensaje: si son muchos avisos se mandan en varios
export function partir(texto, max = 3800) {
  const bloques = texto.split("\n\n"), salida = [];
  let actual = "";
  for (const b of bloques) {
    if (actual && (actual + "\n\n" + b).length > max) { salida.push(actual); actual = b; }
    else actual = actual ? actual + "\n\n" + b : b;
  }
  if (actual) salida.push(actual);
  return salida;
}

// lo corre Vercel una vez al día; "forzar" (a mano, con clave) lo manda aunque ya se haya mandado hoy
export async function avisarEquipos(d, { forzar = false, ahora = new Date() } = {}) {
  const hoy = hoyCancun(ahora);
  const marca = await d.db.config("aviso_equipos");
  if (!forzar && marca.fecha === hoy) return { yaEnviadoHoy: true };
  const grupo = await d.db.grupoJefes();
  if (!grupo) return { sinGrupo: true };
  const [rentas, equipos] = await Promise.all([d.db.filas("alquileres"), d.db.filas("equipos_internos")]);
  const texto = textoAvisosEquipos({ rentas, equipos, hoy });
  let enviados = 0;
  for (const parte of texto ? partir(texto) : []) { await d.tg.texto(grupo, parte); enviados++; }
  await d.db.guardarConfig("aviso_equipos", { fecha: hoy, enviados, en: new Date().toISOString() });
  return { enviados, rentas: rentas.length, equipos: equipos.length };
}

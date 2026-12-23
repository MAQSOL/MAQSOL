/* global process */
// La oficina le avisa a un operador por Telegram (desde Asistencias, con la sesión de la oficina).
// - "incorrecto": tu registro del día fue marcado como incorrecto.
//   POST { tipo: "incorrecto", colaborador, dia: "Lunes 21/12", entrada, salida, razon }
// - "reiniciar": la oficina borró su entrada y salida del día para que las vuelva a marcar; si es HOY,
//   además le da acceso para marcar aunque ya pasó la hora de entrada (no tiene que pedirlo a soporte).
//   POST { tipo: "reiniciar", colaborador, dia: "Lunes 21/12", hoy: true }
// - "manual": la oficina le registró a mano su entrada o su salida de hoy (no pudo marcarla).
//   POST { tipo: "manual", colaborador, marca: "entrada" | "salida", hora: "07:30" }
// Authorization: Bearer <sesión de la oficina>
import { usuarioValido } from "./_bot/sesion.js";
import { tg } from "./_bot/telegram.js";
import { crearDb } from "./_bot/conexiones.js";

const limpio = (t, max) => String(t || "").replace(/[*_`[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const hora12 = (h) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || ""));
  if (!m) return "";
  const hh = +m[1];
  return `${hh % 12 || 12}:${m[2]} ${hh < 12 ? "a. m." : "p. m."}`;
};

export function textoIncorrecto({ nombre, dia, entrada, salida, razon }) {
  const horas = [entrada && "entrada " + hora12(entrada), salida && "salida " + hora12(salida)].filter(Boolean).join(" · ");
  return `⚠️ *Registro incorrecto*\n\nHola ${nombre}, la oficina marcó como *incorrecto* tu registro del *${dia}*${horas ? ` (${horas})` : ""}, así que *no pasó a tu asistencia*.` +
    (razon ? `\n\n💬 Motivo: ${razon}` : "") +
    `\n\nSi crees que es un error, comunícate con soporte.`;
}

export function textoReinicio({ nombre, dia }) {
  return `🔄 *Registro reiniciado*\n\nHola ${nombre}, la oficina reinició tu registro del *${dia}*. Ya puedes volver a marcar tu *entrada* y tu *salida*.`;
}

export function textoManual({ nombre, marca, hora }) {
  return marca === "salida"
    ? `📝 *Salida registrada por la oficina*\n\nHola ${nombre}, la oficina registró tu *salida* de hoy a las *${hora12(hora)}*`
    : `📝 *Entrada registrada por la oficina*\n\nHola ${nombre}, la oficina registró tu *entrada* de hoy a las *${hora12(hora)}*\n\nAl terminar tu jornada marca tu *salida* con la *foto del horómetro*.`;
}

const hoyCancun = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Cancun" }); // AAAA-MM-DD

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!(await usuarioValido(token))) return res.status(401).json({ error: "Sesión no válida. Vuelve a iniciar sesión." });
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: "El bot de Telegram no está configurado." });

  const b = req.body || {};
  if (!["incorrecto", "reiniciar", "manual"].includes(b.tipo)) return res.status(400).json({ error: "Aviso no válido." });
  const colaborador = limpio(b.colaborador, 60);
  if (!colaborador) return res.status(400).json({ error: "Falta el colaborador." });

  const db = crearDb();
  // reinicio de HOY: queda con acceso para marcar fuera de horario (como si soporte lo hubiera autorizado)
  if (b.tipo === "reiniciar" && b.hoy === true) {
    try {
      await db.guardarPermiso(colaborador, { fecha: hoyCancun(), estado: "autorizado", razon: "Registro reiniciado por la oficina", respondidoEn: new Date().toISOString() });
    } catch (e) {
      console.error("Permiso de reinicio", colaborador, e?.message || e);
      return res.status(500).json({ error: "No se pudo dar acceso para volver a marcar." });
    }
  }
  // sus chats: los que ya entraron al bot (con su usuario y NIP o con su número)
  const chats = await db.chatsTelegram();
  let enviados = 0;
  for (const c of chats) {
    try {
      const op = await db.operador(c.tel);
      if (!op?.ok || op.id !== colaborador) continue;
      const nombre = String(op.nombre || "").split(" ")[0];
      await tg.texto(c.chatId, b.tipo === "manual"
        ? textoManual({ nombre, marca: b.marca === "salida" ? "salida" : "entrada", hora: limpio(b.hora, 5) })
        : b.tipo === "reiniciar"
        ? textoReinicio({ nombre, dia: limpio(b.dia, 40) })
        : textoIncorrecto({ nombre, dia: limpio(b.dia, 40), entrada: limpio(b.entrada, 5), salida: limpio(b.salida, 5), razon: limpio(b.razon, 300) }));
      enviados++;
    } catch (e) {
      console.error("Aviso " + b.tipo, c.chatId, e?.message || e);
    }
  }
  return res.status(200).json({ ok: true, enviados });
}

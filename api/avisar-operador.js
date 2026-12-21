/* global process */
// La oficina le avisa a un operador por Telegram (desde Asistencias, con la sesión de la oficina).
// Por ahora: "tu registro del día fue marcado como incorrecto".
// POST { tipo: "incorrecto", colaborador, dia: "Lunes 21/12", entrada, salida, razon }  ·  Authorization: Bearer <sesión>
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

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!(await usuarioValido(token))) return res.status(401).json({ error: "Sesión no válida. Vuelve a iniciar sesión." });
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: "El bot de Telegram no está configurado." });

  const b = req.body || {};
  if (b.tipo !== "incorrecto") return res.status(400).json({ error: "Aviso no válido." });
  const colaborador = limpio(b.colaborador, 60);
  if (!colaborador) return res.status(400).json({ error: "Falta el colaborador." });

  const db = crearDb();
  // sus chats: los que ya entraron al bot (con su usuario y NIP o con su número)
  const chats = await db.chatsTelegram();
  let enviados = 0;
  for (const c of chats) {
    try {
      const op = await db.operador(c.tel);
      if (!op?.ok || op.id !== colaborador) continue;
      const nombre = String(op.nombre || "").split(" ")[0];
      await tg.texto(c.chatId, textoIncorrecto({ nombre, dia: limpio(b.dia, 40), entrada: limpio(b.entrada, 5), salida: limpio(b.salida, 5), razon: limpio(b.razon, 300) }));
      enviados++;
    } catch (e) {
      console.error("Aviso incorrecto", c.chatId, e?.message || e);
    }
  }
  return res.status(200).json({ ok: true, enviados });
}

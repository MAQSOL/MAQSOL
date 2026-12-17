/* global process, Buffer */
// Webhook del bot de Telegram (Telegram → aquí). Es el mismo bot de los operadores que el de WhatsApp:
// marcan entrada y salida con la foto del horómetro y llenan su reporte; el bot les regresa el PDF.
// Variables de entorno en Vercel (Settings → Environment Variables):
//   TELEGRAM_BOT_TOKEN        la clave que da @BotFather al crear el bot
//   TELEGRAM_WEBHOOK_SECRET   una palabra secreta inventada (solo letras, números, _ y -)
//   SUPABASE_SERVICE_ROLE_KEY llave service_role de Supabase (Settings → API). Nunca va en la página.
//   (usa VITE_SUPABASE_URL, que ya existe)
// Para conectarlo, una sola vez después de poner las variables, abrir en el navegador:
//   https://maqsol.vercel.app/api/telegram?configurar=<TELEGRAM_WEBHOOK_SECRET>
import crypto from "crypto";
import { atenderTelegram, tg, bajarImagenTG } from "./_bot/telegram.js";
import { pdfReporteOperacion } from "./_bot/pdf.js";
import { crearDb } from "./_bot/conexiones.js";

export const config = { maxDuration: 30 };

const listo = () => ["TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "SUPABASE_SERVICE_ROLE_KEY"].every((k) => process.env[k]);

function igual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function telegramApi(metodo, cuerpo) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${metodo}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo)
  });
  return r.json().catch(() => ({ ok: false }));
}

export default async function handler(req, res) {
  if (!listo()) return res.status(503).json({ error: "El bot de Telegram todavía no está configurado." });

  // conectar el bot con esta dirección (una sola vez)
  if (req.method === "GET") {
    const q = req.query || {};
    if (!q.configurar) return res.status(200).json({ ok: true, bot: "MAQSOL" });
    if (!igual(q.configurar, process.env.TELEGRAM_WEBHOOK_SECRET)) return res.status(403).json({ error: "Clave incorrecta." });
    const url = `https://${req.headers["x-forwarded-host"] || req.headers.host}/api/telegram`;
    const hook = await telegramApi("setWebhook", {
      url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"], drop_pending_updates: true
    });
    const comandos = await telegramApi("setMyCommands", { commands: [
      { command: "start", description: "Ver cómo va mi día" },
      { command: "reporte", description: "Ver mi reporte de hoy" },
      { command: "cancelar", description: "Empezar de nuevo" }
    ] });
    const info = await telegramApi("getMe", {});
    return res.status(hook.ok ? 200 : 500).json({
      conectado: !!hook.ok, bot: info.result?.username ? "@" + info.result.username : null, direccion: url,
      comandos: !!comandos.ok, detalle: hook.description || ""
    });
  }
  if (req.method !== "POST") return res.status(405).end();

  // solo Telegram conoce la palabra secreta (la manda en cada mensaje)
  if (!igual(req.headers["x-telegram-bot-api-secret-token"], process.env.TELEGRAM_WEBHOOK_SECRET)) return res.status(401).end();

  let update = req.body;
  if (typeof update === "string") { try { update = JSON.parse(update); } catch { return res.status(400).end(); } }
  if (!update || typeof update !== "object") return res.status(400).end();

  // los comandos del menú de Telegram llegan como "/reporte", "/cancelar"
  const texto = update.message?.text;
  if (typeof texto === "string" && /^\/(reporte|cancelar)\b/.test(texto)) update.message.text = texto.slice(1).split(/[\s@]/)[0];

  const chatId = update.message?.chat?.id || update.callback_query?.message?.chat?.id;
  try {
    await atenderTelegram(update, { tg, db: crearDb(), media: bajarImagenTG, pdf: pdfReporteOperacion });
  } catch (e) {
    console.error("Bot Telegram:", e?.message || e);
    if (chatId) { try { await tg.texto(chatId, "Algo falló de nuestro lado 🙏 Intenta de nuevo en un momento."); } catch { /* sin conexión con Telegram */ } }
  }
  // a Telegram siempre se le contesta 200 (si no, reintenta y llegan mensajes repetidos)
  return res.status(200).json({ ok: true });
}

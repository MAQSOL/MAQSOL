/* global process, Buffer */
// Webhook del bot de WhatsApp (Meta → aquí). Los operadores marcan entrada y salida con la foto
// del horómetro y llenan su reporte de operación; el bot les regresa el PDF.
// Variables de entorno en Vercel (Settings → Environment Variables):
//   WHATSAPP_TOKEN          token permanente del usuario de sistema de Meta
//   WHATSAPP_PHONE_ID       id del número del bot (WhatsApp → API Setup)
//   WHATSAPP_VERIFY_TOKEN   palabra secreta que se pone también en Meta al registrar el webhook
//   WHATSAPP_APP_SECRET     "App secret" de la app de Meta (para comprobar que el mensaje viene de Meta)
//   SUPABASE_SERVICE_ROLE_KEY  llave service_role de Supabase (Settings → API). Nunca va en la página.
//   (usa VITE_SUPABASE_URL, que ya existe)
import crypto from "crypto";
import { procesar } from "./_bot/flujo.js";
import { pdfReporteOperacion } from "./_bot/pdf.js";
import { wa, bajarImagen, crearDb } from "./_bot/conexiones.js";

export const config = { api: { bodyParser: false }, maxDuration: 30 };

const listo = () => ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "SUPABASE_SERVICE_ROLE_KEY"].every((k) => process.env[k]);

// el texto tal cual llegó (la firma de Meta se calcula sobre él; no se debe leer req.body antes)
async function cuerpoCrudo(req) {
  const partes = [];
  for await (const p of req) partes.push(typeof p === "string" ? Buffer.from(p) : p);
  if (partes.length) return Buffer.concat(partes).toString("utf8");
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  return typeof req.body === "string" ? req.body : "";
}

function firmaValida(crudo, firma) {
  if (!firma || !firma.startsWith("sha256=")) return false;
  const esperada = "sha256=" + crypto.createHmac("sha256", process.env.WHATSAPP_APP_SECRET).update(crudo, "utf8").digest("hex");
  const a = Buffer.from(esperada), b = Buffer.from(firma);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// mensaje de Meta → { de, id, tipo, texto, boton, imagenId, caption }
function leerMensaje(m) {
  const base = { de: m.from, id: m.id, tipo: m.type, texto: "", boton: "", imagenId: "", caption: "" };
  if (m.type === "text") return { ...base, texto: m.text?.body || "" };
  if (m.type === "image") return { ...base, imagenId: m.image?.id, caption: m.image?.caption || "" };
  if (m.type === "interactive") {
    const r = m.interactive?.button_reply || m.interactive?.list_reply || {};
    return { ...base, tipo: "interactive", boton: r.id || "", texto: r.title || "" };
  }
  if (m.type === "button") return { ...base, tipo: "interactive", boton: m.button?.payload || "", texto: m.button?.text || "" };
  if (m.type === "audio") return { ...base, tipo: "audio" };
  return { ...base, tipo: "otro" };
}

export default async function handler(req, res) {
  if (!listo()) return res.status(503).json({ error: "El bot de WhatsApp todavía no está configurado." });

  // Meta comprueba el webhook al registrarlo
  if (req.method === "GET") {
    const q = req.query || {};
    if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] === process.env.WHATSAPP_VERIFY_TOKEN) return res.status(200).send(q["hub.challenge"]);
    return res.status(403).send("No");
  }
  if (req.method !== "POST") return res.status(405).end();

  const crudo = await cuerpoCrudo(req);
  if (!firmaValida(crudo, req.headers["x-hub-signature-256"])) return res.status(401).end();

  let cuerpo;
  try { cuerpo = JSON.parse(crudo); } catch { return res.status(400).end(); }
  const mensajes = (cuerpo.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => c.value?.messages || []));

  for (const m of mensajes) {
    const msg = leerMensaje(m);
    const db = crearDb();
    try {
      if (await db.yaVisto(msg.de, msg.id)) continue;
      await procesar(msg, { db, wa, media: bajarImagen, pdf: pdfReporteOperacion });
    } catch (e) {
      console.error("Bot WhatsApp:", e?.message || e);
      try { await wa.texto(msg.de, "Algo falló de nuestro lado 🙏 Intenta de nuevo en un momento."); } catch { /* sin conexión con WhatsApp */ }
    }
  }
  // a Meta siempre se le contesta 200 (si no, reintenta y llegan mensajes repetidos)
  return res.status(200).json({ ok: true });
}

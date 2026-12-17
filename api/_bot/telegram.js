/* global process, Buffer */
// Conexión con Telegram (Bot API) y el "puente" entre Telegram y la plática del bot (flujo.js).
// La plática es la misma que la de WhatsApp: aquí solo se traduce cómo llegan y cómo salen los mensajes.
//
// Telegram no le pasa al bot el número del operador. La primera vez el bot le pide tocar
// "Compartir mi número"; ese número (el mismo que la oficina captura en Reportes de operador)
// se guarda junto con su chat y desde ahí ya lo reconoce.

import { procesar, textoError, hora12 } from "./flujo.js";

const API = (metodo) => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${metodo}`;

async function llamar(metodo, cuerpo) {
  const esForm = typeof FormData !== "undefined" && cuerpo instanceof FormData;
  const r = await fetch(API(metodo), esForm
    ? { method: "POST", body: cuerpo }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(`Telegram ${metodo} ${r.status}: ${j.description || "error"}`);
  return j.result;
}

// los textos del bot usan *negritas* (estilo WhatsApp), que Telegram entiende con parse_mode "Markdown".
// Si un nombre trae un _ o un * suelto Telegram no lo acepta: entonces se manda sin formato.
const sinFormato = (t) => String(t || "").replace(/\*/g, "");
async function conFormato(metodo, armar) {
  try { return await llamar(metodo, armar(true)); } catch (e) {
    if (!/parse entities|can't find end/i.test(e.message)) throw e;
    return llamar(metodo, armar(false));
  }
}
// un botón por renglón: se leen mejor en el celular
const teclado = (bs) => ({ inline_keyboard: bs.map((b) => [{ text: b.title.slice(0, 60), callback_data: String(b.id).slice(0, 64) }]) });

export const tg = {
  texto: (chat, body, { quitarTeclado = false } = {}) => conFormato("sendMessage", (fmt) => ({
    chat_id: chat, text: (fmt ? body : sinFormato(body)).slice(0, 4096), ...(fmt ? { parse_mode: "Markdown" } : {}),
    link_preview_options: { is_disabled: true }, ...(quitarTeclado ? { reply_markup: { remove_keyboard: true } } : {})
  })),
  botones: (chat, body, bs) => conFormato("sendMessage", (fmt) => ({
    chat_id: chat, text: (fmt ? body : sinFormato(body)).slice(0, 4096), ...(fmt ? { parse_mode: "Markdown" } : {}), reply_markup: teclado(bs)
  })),
  // botón grande abajo del chat que manda su propio contacto (con su número)
  pedirNumero: (chat, body) => conFormato("sendMessage", (fmt) => ({
    chat_id: chat, text: fmt ? body : sinFormato(body), ...(fmt ? { parse_mode: "Markdown" } : {}),
    reply_markup: { keyboard: [[{ text: "📱 Compartir mi número", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }
  })),
  documento: (chat, { nombre, bytes }, caption, bs = []) => conFormato("sendDocument", (fmt) => {
    const form = new FormData();
    form.append("chat_id", String(chat));
    form.append("document", new Blob([bytes], { type: "application/pdf" }), nombre);
    form.append("caption", (fmt ? caption : sinFormato(caption)).slice(0, 1024));
    if (fmt) form.append("parse_mode", "Markdown");
    if (bs.length) form.append("reply_markup", JSON.stringify(teclado(bs)));
    return form;
  }),
  // al tocar un botón: quita el "cargando" del botón y los botones de ese mensaje (para que no se toquen dos veces)
  responderBoton: (id) => llamar("answerCallbackQuery", { callback_query_id: id }),
  quitarBotones: (chat, mensajeId) => llamar("editMessageReplyMarkup", { chat_id: chat, message_id: mensajeId, reply_markup: { inline_keyboard: [] } })
};

// foto que mandó el operador → "data:image/jpeg;base64,..."
export async function bajarImagenTG(fileId) {
  try {
    const { file_path } = await llamar("getFile", { file_id: fileId });
    const r = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${file_path}`);
    if (!r.ok) return null;
    const tipo = /\.png$/i.test(file_path || "") ? "image/png" : "image/jpeg";
    return `data:${tipo};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export const telDe = (numero) => String(numero || "").replace(/\D/g, "");

const BIENVENIDA = "Hola 👋 Soy el bot de *MAQSOL* para marcar tu entrada, tu salida y hacer tu reporte del día.\n\nPara reconocerte, toca el botón *Compartir mi número* 👇";

// ---- mensajes que el bot manda solo (los programa vercel.json) ----
// "entrada" (8:00 a. m.): a quien no ha marcado entrada → ¿ya estás en obra? manda la foto del horómetro.
// "salida" (6:00 p. m.): a quien marcó entrada y no salida → foto del horómetro y lo que se le va a preguntar.
//                        Si ya marcó salida pero no hizo su reporte, se lo recuerda.
// Cada aviso se manda una sola vez al día por operador (aunque Vercel llame dos veces).
const primerNombre = (n) => String(n || "").trim().split(/\s+/)[0] || "";

export function textoAviso(tipo, op) {
  const nombre = primerNombre(op.nombre);
  const hoy = `${op.equipo}${op.obra ? " · " + op.obra : ""}`;
  if (tipo === "entrada") {
    if (op.entrada) return "";
    return `Buenos días ${nombre} 👋 ¿Ya estás en obra?\nHoy: ${hoy}\n\nPara registrar tu *entrada* mándame la *foto del horómetro* con el número escrito en el mensaje de la foto. Se registra la hora en que la mandes.`;
  }
  if (!op.entrada) return "";
  if (!op.salida) return `Hola ${nombre}, ¿ya terminaste tu jornada? 🏁\n\nPara registrar tu *salida* mándame la *foto del horómetro* con el número escrito en el mensaje.\n\nDespués te pregunto para tu reporte:\n1. Si tu comida fue de 1:00 a 2:00\n2. Si tuviste algún inconveniente en el día\n3. Qué trabajos hiciste`;
  if (!op.reporte) return `Hola ${nombre}. Marcaste tu salida a las ${hora12(op.salida)} ✓ pero te falta tu reporte de hoy.\n\nEscríbeme *hola* y te hago las preguntas (comida, inconvenientes y trabajos).`;
  return "";
}

export async function avisarTelegram(tipo, d) {
  const cuenta = { tipo, chats: 0, enviados: 0, yaAvisados: 0, sinPendiente: 0, errores: 0 };
  const chats = await d.db.chatsTelegram();
  cuenta.chats = chats.length;
  for (const c of chats) {
    try {
      const op = await d.db.operador(c.tel);
      if (!op?.ok || !op.equipoId || op.confirmado) { cuenta.sinPendiente++; continue; }
      if (c.avisos[tipo] === op.fechaISO) { cuenta.yaAvisados++; continue; }
      const texto = textoAviso(tipo, op);
      if (!texto) { cuenta.sinPendiente++; continue; }
      await d.tg.texto(c.chatId, texto);
      await d.db.apuntarAviso(c.chatId, tipo, op.fechaISO);
      cuenta.enviados++;
    } catch (e) {
      cuenta.errores++;
      console.error("Aviso Telegram", tipo, c.chatId, e?.message || e);
    }
  }
  return cuenta;
}

// update de Telegram → plática del bot.
// d: { tg, db (con telDeChat y guardarChat), media(fileId), pdf, procesar? }
export async function atenderTelegram(update, d) {
  const correr = d.procesar || procesar;
  const cb = update.callback_query;
  const m = update.message || cb?.message;
  const chat = m?.chat;
  if (!chat || chat.type !== "private") return;   // solo pláticas uno a uno
  const chatId = chat.id;

  if (cb) {
    try { await d.tg.responderBoton(cb.id); } catch { /* ya respondido */ }
    try { await d.tg.quitarBotones(chatId, cb.message.message_id); } catch { /* mensaje viejo */ }
  }

  let tel = await d.db.telDeChat(chatId);
  let msg = null;

  // compartió su contacto: se revisa que sea el suyo y que esté dado de alta
  if (!cb && m.contact) {
    if (m.contact.user_id !== m.from?.id) return d.tg.pedirNumero(chatId, "Ese contacto no es el tuyo 🙂 Toca el botón *Compartir mi número* 👇");
    const nuevo = telDe(m.contact.phone_number);
    const op = await d.db.operador(nuevo);
    if (!op?.ok) return d.tg.texto(chatId, textoError(op?.error || "sin_registro"), { quitarTeclado: true });
    await d.db.guardarChat(chatId, nuevo);
    tel = nuevo;
    await d.tg.texto(chatId, "✓ Listo, ya te reconozco.", { quitarTeclado: true });
    msg = { tipo: "text", texto: "hola" };
  }

  if (!tel) return d.tg.pedirNumero(chatId, BIENVENIDA);

  if (!msg) {
    if (cb) {
      const etiqueta = (cb.message?.reply_markup?.inline_keyboard || []).flat().find((b) => b.callback_data === cb.data)?.text || "";
      msg = { tipo: "interactive", boton: cb.data || "", texto: etiqueta };
    } else if (m.photo?.length) {
      msg = { tipo: "image", imagenId: m.photo[m.photo.length - 1].file_id, caption: m.caption || "" };
    } else if (m.document && /^image\//.test(m.document.mime_type || "")) {
      msg = { tipo: "image", imagenId: m.document.file_id, caption: m.caption || "" };
    } else if (m.voice || m.audio || m.video_note) {
      msg = { tipo: "audio" };
    } else if (typeof m.text === "string") {
      msg = { tipo: "text", texto: /^\/start\b/.test(m.text) ? "hola" : m.text };
    } else {
      msg = { tipo: "otro" };
    }
  }
  msg = { de: tel, id: `tg${update.update_id}`, texto: "", boton: "", imagenId: "", caption: "", ...msg };
  if (await d.db.yaVisto(tel, msg.id)) return;

  // la plática le contesta "al teléfono"; aquí se manda a su chat de Telegram
  const canal = {
    texto: (_to, body) => d.tg.texto(chatId, body),
    botones: (_to, body, bs) => d.tg.botones(chatId, body, bs),
    documento: (_to, pdf, caption, bs) => d.tg.documento(chatId, pdf, caption, bs)
  };
  return correr(msg, { db: d.db, wa: canal, media: d.media, pdf: d.pdf });
}

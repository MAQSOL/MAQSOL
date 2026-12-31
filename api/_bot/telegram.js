/* global process, Buffer */
// Conexión con Telegram (Bot API) y el "puente" entre Telegram y la plática del bot (flujo.js).
// La plática es la misma que la de WhatsApp: aquí solo se traduce cómo llegan y cómo salen los mensajes.
//
// Telegram no le pasa al bot el número del operador. La primera vez el operador entra escribiendo
// su usuario y su NIP (los mismos del QR de la máquina), o tocando "Compartir mi número" si la
// oficina capturó su teléfono en Reportes de operador. Su chat queda ligado y desde ahí ya lo reconoce
// (por teléfono, o por "col:<id>" si entró con usuario). Con "salir" se desliga.

import { procesar, textoError, hora12, soloPersonal, HORA_LIMITE } from "./flujo.js";
import { ZONA_BASE, zonaValida, horaEn } from "./zona.js";
import { atenderCuenta } from "./cuentas.js";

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
  // foto ya subida a Telegram (por su file_id), con texto abajo
  foto: (chat, fileId, caption) => conFormato("sendPhoto", (fmt) => ({
    chat_id: chat, photo: fileId, caption: (fmt ? caption : sinFormato(caption)).slice(0, 1024), ...(fmt ? { parse_mode: "Markdown" } : {})
  })),
  // foto que no está en Telegram (la del portal "Soy operador"): se sube desde "data:image/...;base64,..."
  fotoSubida: (chat, dataUrl, caption) => conFormato("sendPhoto", (fmt) => {
    const [cabeza, b64] = String(dataUrl || "").split(",");
    const tipo = /png/.test(cabeza) ? "image/png" : "image/jpeg";
    const form = new FormData();
    form.append("chat_id", String(chat));
    form.append("photo", new Blob([Buffer.from(b64 || "", "base64")], { type: tipo }), tipo === "image/png" ? "horometro.png" : "horometro.jpg");
    form.append("caption", (fmt ? caption : sinFormato(caption)).slice(0, 1024));
    if (fmt) form.append("parse_mode", "Markdown");
    return form;
  }),
  // borra un mensaje del operador (el de su NIP, para que no se quede a la vista)
  borrar: (chat, mensajeId) => llamar("deleteMessage", { chat_id: chat, message_id: mensajeId }),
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

const COMO_ENTRAR = "Escribe tu *usuario* y tu *NIP* (los mismos del QR de la máquina), separados por un espacio. Ejemplo:\n*juan 1234*";
const BIENVENIDA = `Hola 👋 Soy el bot de *MAQSOL* para marcar tu entrada, tu salida y hacer tu reporte del día.\n\nPara entrar: ${COMO_ENTRAR}\n\nSi la oficina registró tu teléfono, también puedes tocar *Compartir mi número* 👇`;

// ---- mensajes que el bot manda solo (los programa vercel.json) ----
// "entrada" (8:00 a. m.): a quien no ha marcado entrada → ¿ya estás en obra? manda la foto del horómetro.
// "salida" (6:00 p. m.): a quien marcó entrada y no salida → foto del horómetro y lo que se le va a preguntar.
//                        Si ya marcó salida pero no hizo su reporte, se lo recuerda.
// Cada aviso se manda una sola vez al día por operador (aunque Vercel llame dos veces).
const primerNombre = (n) => String(n || "").trim().split(/\s+/)[0] || "";

export function textoAviso(tipo, op) {
  const nombre = primerNombre(op.nombre);
  // 11 a. m. y 3 p. m.: a quien trabaja hoy con máquina (ya marcó entrada y todavía no sale)
  if (tipo === "diesel11" || tipo === "diesel15") {
    const conMaquina = op.equipoId && !soloPersonal(op) && op.horoEntrada;
    if (!conMaquina || !op.entrada || op.salida) return "";
    return `⛽ Hola ${nombre}, recuerda estar al pendiente del *diésel* de tu máquina (${op.equipo}) y solicitarlo con *anticipación*.\n\nSi lo necesitas, escribe *combustible* y mándame la foto del tablero donde se vea el nivel.`;
  }
  const hoy = `${op.equipo}${op.obra ? " · " + op.obra : ""}`;
  // sin máquina asignada, o entró sin horómetro: es personal operativo (foto de donde está, sin reporte)
  const personal = soloPersonal(op) || !op.equipoId || (op.entrada && !op.horoEntrada);
  if (personal) {
    if (tipo === "entrada") return op.entrada ? "" : `Buenos días ${nombre} 👋 ¿Ya estás en tu trabajo?\n\nPara registrar tu *entrada* escríbeme *hola* o mándame una *foto* de donde estás.`;
    return op.entrada && !op.salida ? `Hola ${nombre}, ¿ya terminaste tu jornada? 🏁\n\nPara registrar tu *salida* mándame una *foto* de donde estás.` : "";
  }
  if (tipo === "entrada") {
    if (op.entrada) return "";
    return `Buenos días ${nombre} 👋 ¿Ya estás en obra?\nHoy: ${hoy}\n\nPara registrar tu *entrada* mándame la *foto del horómetro* con el número escrito en el mensaje de la foto. Se registra la hora en que la mandes.`;
  }
  if (!op.entrada) return "";
  if (!op.salida) return `Hola ${nombre}, ¿ya terminaste tu jornada? 🏁\n\nPara registrar tu *salida* mándame la *foto del horómetro* con el número escrito en el mensaje.\n\nDespués te pregunto para tu reporte:\n1. Si tu comida fue de 1:00 a 2:00\n2. Si tuviste algún inconveniente en el día\n3. Qué trabajos hiciste`;
  if (!op.reporte) return `Hola ${nombre}. Marcaste tu salida a las ${hora12(op.salida)} ✓ pero te falta tu reporte de hoy.\n\nEscríbeme *hola* y te hago las preguntas (comida, inconvenientes y trabajos).`;
  return "";
}

// hora (de SU zona) a la que le toca cada mensaje. Vercel corre cada aviso a la hora de Cancún y una
// hora después (la del centro del país); con porHora cada quien lo recibe solo cuando en su zona es esa hora.
const HORA_AVISO = { entrada: "08", diesel11: "11", diesel15: "15", salida: "18" };

export async function avisarTelegram(tipo, d, { porHora = false } = {}) {
  const cuenta = { tipo, chats: 0, enviados: 0, yaAvisados: 0, sinPendiente: 0, otraHora: 0, errores: 0 };
  const chats = await d.db.chatsTelegram();
  cuenta.chats = chats.length;
  for (const c of chats) {
    try {
      const op = await d.db.operador(c.tel);
      if (!op?.ok || op.confirmado) { cuenta.sinPendiente++; continue; }
      if (c.avisos[tipo] === op.fechaISO) { cuenta.yaAvisados++; continue; }
      if (porHora) {
        let zona = "";
        try { zona = d.db.zona ? await d.db.zona(op.id) : ""; } catch { /* sin zona: Cancún */ }
        if (horaEn(zonaValida(zona) || ZONA_BASE).slice(0, 2) !== HORA_AVISO[tipo]) { cuenta.otraHora++; continue; }
      }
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

// ---- grupo de los jefes ----
// Un grupo de Telegram donde están los jefes y el bot. Ahí llega cada entrada y salida (con la foto
// del horómetro) y el PDF de cada reporte. Los operadores no están en ese grupo ni se ven entre ellos.
// Se activa escribiendo /activar en el grupo; solo puede haber uno. Para cambiarlo: /desactivar en el
// grupo activo y /activar en el nuevo.
const SIGNO = { entrada: "🟢", salida: "🔴" };
export function textoJefes(ev) {
  const op = ev.op || {};
  const z = ev.zona ? ` _(${ev.zona})_` : ""; // quien trabaja en otro estado: su hora, con el nombre de su zona
  const maquina = [op.equipo, op.obra].filter(Boolean).join(" · ");
  if (ev.tipo === "reporte") {
    const r = ev.reporte || {};
    return `📄 *Reporte ${r.folio || ""}* · ${op.nombre || ""}\n${maquina}\n${r.fecha || ""} · ${r.horasTrabajadas || "0"} h trabajadas`;
  }
  if (ev.tipo === "combustible") {
    return `⛽ *SOLICITUD DE COMBUSTIBLE* · ${hora12(ev.hora)}${z}\n👷 *${op.nombre || ""}*\n🚜 ${maquina || "—"}${ev.nota ? "\n💬 " + ev.nota : ""}` +
      (ev.pidio ? `\n📴 Sin señal: la pidió a las ${hora12(ev.pidio)}${ev.pidioFecha ? " del " + ev.pidioFecha : ""}` : "");
  }
  if (ev.personal) return `${SIGNO[ev.tipo] || "•"} *${String(ev.tipo || "").toUpperCase()}* · ${hora12(ev.hora)}${z}\n👷 *${op.nombre || ""}*\n🧰 Personal operativo${op.obra ? "\n📍 " + op.obra : ""}`;
  return `${SIGNO[ev.tipo] || "•"} *${String(ev.tipo || "").toUpperCase()}* · ${hora12(ev.hora)}${z}\n👷 *${op.nombre || ""}*\n🚜 ${maquina}\n⏱ Horómetro: ${ev.horometro || "—"}${ev.fueraHorario ? "\n⏰ Fuera de horario (con acceso de soporte)" : ""}${ev.sinSenal ? `\n📴 Sin señal: la marcó a las ${hora12(ev.hora)} y llegó a las ${hora12(ev.llego)}` : ""}`;
}

// ---- soporte: da acceso para registrar la entrada después de la hora límite ----
// Le llega SOLO a soporte (en privado) con la hora y la razón; el grupo solo ve la entrada cuando se registra.
// chatId: el chat de Telegram del operador para avisarle cuando le den acceso ("" si lo pidió desde la app).
export function crearPedirSoporte(d, chatId = "", desdeApp = false) {
  return async ({ op, razon, hora, zona = "" }) => {
    const soporte = await d.db.soporte();
    if (!soporte) return false;
    await d.db.guardarPermiso(op.id, { fecha: op.fechaISO, estado: "pendiente", razon, hora, chatId: chatId ? String(chatId) : "", pedidoEn: new Date().toISOString() });
    const maquina = [op.equipo, op.obra].filter(Boolean).join(" · ");
    await d.tg.botones(soporte,
      `⏰ *Entrada fuera de horario*\n👷 *${op.nombre || ""}*${maquina ? "\n🚜 " + maquina : ""}\n🕒 Quiere registrar su entrada a las ${hora12(hora)}${zona ? " " + zona : ""} (límite ${hora12(HORA_LIMITE)})\n💬 Razón: ${razon}${desdeApp ? "\n📱 _desde la app_" : ""}\n\n¿Le das acceso para registrar su entrada?`,
      [{ id: `perm:ok:${op.id}`, title: "✓ Dar acceso" }, { id: `perm:no:${op.id}`, title: "✗ No" }]);
    return true;
  };
}

// soporte tocó "Dar acceso" o "No"
async function atenderPermiso(data, chatId, d) {
  const [, accion, colab] = String(data).split(":");
  if (String(chatId) !== (await d.db.soporte())) return d.tg.texto(chatId, "Solo soporte puede dar este acceso.");
  const p = (await d.db.permiso(colab)) || {};
  const op = await d.db.operador("col:" + colab);
  const nombre = op?.ok ? op.nombre : "el operador";
  if (!p.fecha || (op?.ok && p.fecha !== op.fechaISO)) return d.tg.texto(chatId, `Esa solicitud de ${nombre} ya no es de hoy.`);
  if (op?.ok && op.entrada) return d.tg.texto(chatId, `${nombre} ya registró su entrada a las ${hora12(op.entrada)}.`);
  const si = accion === "ok";
  await d.db.guardarPermiso(colab, { ...p, estado: si ? "autorizado" : "negado", respondidoEn: new Date().toISOString() });
  if (p.chatId) {
    try {
      await d.tg.texto(p.chatId, si
        ? "✓ Soporte te dio acceso. Mándame la *foto del horómetro* con el número para registrar tu entrada."
        : "Soporte no autorizó registrar tu entrada de hoy. Comunícate con la oficina.");
    } catch (e) { console.error("Permiso → operador:", e?.message || e); }
  }
  return d.tg.texto(chatId, si ? `✓ Listo, ${nombre} ya puede registrar su entrada.` : `Listo, no se le dio acceso a ${nombre}.`);
}

export function crearAvisoJefes(d) {
  return async (ev) => {
    const grupo = await d.db.grupoJefes();
    if (!grupo) return;
    const texto = textoJefes(ev);
    if (ev.tipo === "reporte" && ev.pdf) return d.tg.documento(grupo, ev.pdf, texto);
    if (ev.fotoId) return d.tg.foto(grupo, ev.fotoId, texto);
    if (ev.fotoDataUrl) return d.tg.fotoSubida(grupo, ev.fotoDataUrl, texto + "\n📱 _desde la app_");
    return d.tg.texto(grupo, texto);
  };
}

// aviso en privado al administrador del bot (quien escribió /admin en el grupo de los jefes):
// problemas de la app de los operadores (celular sin espacio, envíos atorados, errores del servidor)
export function crearAvisoAdmin(d) {
  return async (texto) => {
    const a = await d.db.config("admin");
    if (!a?.chatId) return false;
    await d.tg.texto(a.chatId, texto);
    return true;
  };
}

const AYUDA_GRUPO = "Hola 👋 Soy el bot de asistencias de *MAQSOL*.\n\nEscriban /activar y aquí les mando cada *entrada* y *salida* de los operadores con la foto del horómetro, y el *PDF* de cada reporte.\n\nLos operadores no ven este grupo.";

async function atenderGrupo(m, d) {
  const chatId = String(m.chat.id);
  const activo = await d.db.grupoJefes();
  // Telegram cambia el número del grupo cuando lo vuelve "supergrupo": se actualiza solo
  if (m.migrate_to_chat_id) {
    if (activo === chatId) await d.db.guardarGrupoJefes(String(m.migrate_to_chat_id));
    return;
  }
  if ((m.new_chat_members || []).some((u) => u.is_bot)) return d.tg.texto(chatId, activo === chatId ? "Este grupo ya recibe las asistencias ✓" : AYUDA_GRUPO);
  const cmd = (String(m.text || "").match(/^\/(\w+)/) || [])[1];
  if (cmd === "activar") {
    if (activo === chatId) return d.tg.texto(chatId, "Este grupo ya recibe las asistencias ✓");
    if (activo) return d.tg.texto(chatId, "Ya hay otro grupo recibiendo las asistencias. Para cambiarlo, escriban /desactivar en ese grupo y luego /activar aquí.");
    await d.db.guardarGrupoJefes(chatId);
    return d.tg.texto(chatId, "✓ Listo. Aquí les llegará cada *entrada* y *salida* de los operadores con la foto del horómetro, y el *PDF* de cada reporte.");
  }
  // quien escribe /soporte en el grupo de los jefes recibe (en privado) las solicitudes de entrada fuera de horario
  if (cmd === "soporte") {
    if (activo !== chatId) return d.tg.texto(chatId, "Primero activen este grupo con /activar.");
    const quien = m.from?.id;
    if (!quien) return;
    try {
      await d.tg.texto(quien, "✓ Listo, tú eres *soporte*: aquí te llegarán las solicitudes de los operadores que llegan después de las " + hora12(HORA_LIMITE) + ", con la hora y la razón, para que les des acceso.");
    } catch {
      return d.tg.texto(chatId, "No te puedo escribir en privado. Abre el bot en privado, toca *Iniciar* y vuelve a escribir /soporte aquí.");
    }
    await d.db.guardarSoporte(quien, [m.from.first_name, m.from.last_name].filter(Boolean).join(" "));
    return d.tg.texto(chatId, `✓ ${m.from.first_name || "Listo"}: las solicitudes de entrada fuera de horario te llegarán en privado.`);
  }
  // quien escribe /admin en el grupo de los jefes queda como administrador del bot: le llegan en privado los
  // problemas de la app de los operadores. Solo hay uno; para cambiarlo, el actual escribe /quitaradmin.
  if (cmd === "admin") {
    if (activo !== chatId) return d.tg.texto(chatId, "Primero activen este grupo con /activar.");
    const quien = m.from?.id;
    if (!quien) return;
    const actual = await d.db.config("admin");
    if (actual?.chatId && String(actual.chatId) !== String(quien)) {
      return d.tg.texto(chatId, `El administrador del bot es *${actual.nombre || "otra persona"}*. Para cambiarlo, que escriba /quitaradmin aquí.`);
    }
    try {
      await d.tg.texto(quien, "✓ Listo, tú eres el *administrador* del bot. Aquí te llegan en privado los problemas de la app de los operadores (celular sin espacio, envíos atorados, errores del servidor), para que sepas qué pasó sin tener que preguntarles.");
    } catch {
      return d.tg.texto(chatId, "No te puedo escribir en privado. Abre el bot en privado, toca *Iniciar* y vuelve a escribir /admin aquí.");
    }
    await d.db.guardarConfig("admin", { chatId: String(quien), nombre: [m.from.first_name, m.from.last_name].filter(Boolean).join(" "), desde: new Date().toISOString() });
    return d.tg.texto(chatId, `✓ ${m.from.first_name || "Listo"}: ahora eres el administrador del bot. Los avisos de problemas te llegan en privado.`);
  }
  if (cmd === "quitaradmin") {
    if (activo !== chatId) return;
    const actual = await d.db.config("admin");
    if (!actual?.chatId) return d.tg.texto(chatId, "No hay administrador del bot. Para serlo, escribe /admin aquí.");
    if (String(actual.chatId) !== String(m.from?.id)) return d.tg.texto(chatId, `Solo *${actual.nombre || "el administrador"}* puede quitarse.`);
    await d.db.guardarConfig("admin", { chatId: "", nombre: "", desde: new Date().toISOString() });
    return d.tg.texto(chatId, "Listo, ya no hay administrador del bot. Quien escriba /admin aquí queda como administrador.");
  }
  if (cmd === "desactivar") {
    if (activo !== chatId) return d.tg.texto(chatId, "Este grupo no está recibiendo las asistencias.");
    await d.db.guardarGrupoJefes("");
    return d.tg.texto(chatId, "Listo, aquí ya no llegan las asistencias. Para recibirlas en otro grupo, escriban /activar allá.");
  }
}

// update de Telegram → plática del bot.
// d: { tg, db (con telDeChat y guardarChat), media(fileId), pdf, procesar? }
export async function atenderTelegram(update, d) {
  const correr = d.procesar || procesar;
  const cb = update.callback_query;
  const m = update.message || cb?.message;
  const chat = m?.chat;
  if (chat && (chat.type === "group" || chat.type === "supergroup") && update.message) return atenderGrupo(update.message, d);
  if (!chat || chat.type !== "private") return;   // con los operadores, solo pláticas uno a uno
  const chatId = chat.id;

  if (cb) {
    try { await d.tg.responderBoton(cb.id); } catch { /* ya respondido */ }
    try { await d.tg.quitarBotones(chatId, cb.message.message_id); } catch { /* mensaje viejo */ }
    if (/^perm:(ok|no):/.test(cb.data || "")) return atenderPermiso(cb.data, chatId, d);
    // "Cuenta bloqueada": el administrador toca Reactivar
    if (/^cta:(misma|nueva):/.test(cb.data || "")) return atenderCuenta(cb.data, chatId, d);
  }

  let tel = await d.db.telDeChat(chatId);
  let msg = null;
  const escrito = !cb && typeof m.text === "string" ? m.text.trim() : "";

  // "salir": desliga este chat (para entrar con otro usuario)
  if (/^\/?salir$/i.test(escrito)) {
    if (tel) await d.db.guardarChat(chatId, "");
    return d.tg.pedirNumero(chatId, "Listo, saliste. " + COMO_ENTRAR);
  }
  // entró con usuario y lo dieron de baja (o le quitaron el usuario): que entre de nuevo
  if (tel.startsWith("col:")) {
    const op = await d.db.operador(tel);
    if (!op?.ok && op?.error === "sin_registro") { await d.db.guardarChat(chatId, ""); tel = ""; }
  }

  // escribió "usuario NIP": se revisa igual que en el QR (con bloqueo tras 5 intentos)
  const acceso = !tel && escrito.match(/^@?([\w.-]{2,40})\s+(\d{4})$/);
  if (acceso) {
    try { await d.tg.borrar(chatId, m.message_id); } catch { /* ya no se puede borrar */ }
    const r = await d.db.entrarUsuario(acceso[1].toLowerCase(), acceso[2]);
    if (!r?.ok) return d.tg.pedirNumero(chatId, `${r?.error || "Usuario o NIP incorrecto"}.\n\n${COMO_ENTRAR}`);
    tel = "col:" + r.id;
    await d.db.guardarChat(chatId, tel);
    await d.tg.texto(chatId, `✓ Listo ${primerNombre(r.nombre)}, ya te reconozco. (Borré tu mensaje con el NIP.)`, { quitarTeclado: true });
    msg = { tipo: "text", texto: "hola" };
  }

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
  return correr(msg, { db: d.db, wa: canal, media: d.media, pdf: d.pdf, avisar: crearAvisoJefes(d), pedirSoporte: crearPedirSoporte(d, chatId) });
}

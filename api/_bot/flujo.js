// Plática del bot con el operador (WhatsApp o Telegram): entrada, salida y reporte de operación.
// Antes de su entrada le pregunta cómo viene hoy: "Operador maquinaria" (foto del horómetro + número y reporte)
// o "Personal operativo" (técnicos, ayudantes…: solo una foto de donde está, sin máquina ni reporte).
// No habla directo con WhatsApp/Telegram ni con la base de datos: todo llega en `d`, así se prueba con
// mensajes simulados (scripts de prueba) y en producción lo conectan api/whatsapp.js y api/telegram.js.
//
// Para gastar lo menos posible (Meta cobra por mensaje que manda el bot después de 1,000 al mes),
// cada respuesta junta lo más que puede: la foto con el número en el mismo mensaje, una sola
// pregunta con botones para comida e incidencias, y el PDF con el botón de corregir.
//
// msg: { de, tipo: "text" | "image" | "interactive" | "audio" | "otro", texto, boton, imagenId, caption }
// d:   { db: { operador, estado, guardarEstado, marcar, guardarFoto, guardarReporte, archivos },
//        wa: { texto, botones, documento }, media(imagenId) → dataURL, pdf(reporte, archivos) → { nombre, bytes },
//        avisar?(evento) → aviso al grupo de los jefes (Telegram); si falla, no afecta al operador }

import { rolDe } from "../../src/utils/operadoresQR.js";
import { fraseDelDia, cierreDelDia } from "../../src/utils/frasesOperador.js";
import { ZONA_BASE, zonaValida, horaEn, nombreZona } from "./zona.js";

// técnicos, ayudantes, administrativos… (ROL de su ficha): siempre personal operativo, sin preguntarles.
// Si el SQL bot_rol.sql todavía no está, no llega "rol" y se pregunta como antes.
export const soloPersonal = (op) => !!op && "rol" in op &&
  rolDe({ rol: op.rol, puesto: op.puesto, tipo: op.tipoColab, esOperador: op.esOperador }) !== "operador";

const PIDE_COMBUSTIBLE = /^(\/)?(combustible|diesel|gasolina|gas|pedir (combustible|diesel)|solicitar (combustible|diesel))$/;
const PISTA_COMBUSTIBLE = "\n\n⛽ ¿Necesitas combustible? Escribe *combustible*.";

// ---- hora límite de entrada (solo operadores; los de "horario variable" en su ficha, no) ----
export const HORA_LIMITE = "08:15"; // desde esta hora ya no marca solo: pide acceso a soporte
// sin el SQL nuevo (no llega horarioLibre) no se aplica, para no bloquear a nadie por error
export const aplicaHorario = (op) => !!op && "horarioLibre" in op && !op.horarioLibre && !soloPersonal(op);
// ¿esta entrada (a la hora "hora") necesita permiso? → "" si puede marcar, o el estado del permiso ("ninguno", "pendiente", "negado")
export async function permisoEntrada(op, hora, db) {
  if (!aplicaHorario(op) || !hora || hora < HORA_LIMITE) return "";
  const p = (await db.permiso(op.id)) || {};
  if (p.fecha !== op.fechaISO) return "ninguno";
  return p.estado === "autorizado" ? "" : p.estado || "ninguno";
}

export const B = {
  NORMAL: "todo_normal", OTRA_COMIDA: "otra_comida", INCIDENCIA: "incidencia",
  SIN_INCIDENCIA: "sin_incidencia", COMIDA_OK: "comida_ok", CORREGIR: "corregir", VER: "ver_reporte", SOPORTE: "contactar_soporte",
  MODO_MAQ: "modo_maquina", MODO_PER: "modo_personal",
  ZONA_CANCUN: "zona_cancun", ZONA_CENTRO: "zona_centro", ZONA_PACIFICO: "zona_pacifico"
};

const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const primerNombre = (n) => String(n || "").trim().split(/\s+/)[0] || "";
const minutos = (h) => { const [a, b] = String(h || "").split(":").map(Number); return a * 60 + (b || 0); };
export const hora12 = (h) => {
  const [hh, mm] = String(h || "").split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return h || "";
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
};

// "5764.5", "Horómetro 5,764.5 hrs" → "5764.5"
export function leerNumero(texto) {
  const t = String(texto || "").replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(/(\d),(\d{1,2})(?!\d)/g, "$1.$2");
  const m = t.match(/\d{1,7}(?:\.\d{1,2})?/);
  return m ? m[0] : "";
}

// "1:30 a 2:30", "13 a 14", "de 2 a 3 pm", "no comí" → { inicio, fin } (las horas de 1 a 6 son de la tarde)
export function leerComida(texto) {
  const t = sinAcentos(texto);
  if (/\bno\s*(comi|hubo|tuve)|sin comida|^no$/.test(t)) return { inicio: "", fin: "" };
  const m = t.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:hrs?|h)?\s*(?:a|-|al|hasta|y)\s*(\d{1,2})(?:[:.](\d{2}))?/);
  if (!m) return null;
  const hora = (h, mm) => { let x = Number(h); if (x >= 1 && x <= 6) x += 12; return x <= 23 && Number(mm || 0) <= 59 ? `${String(x).padStart(2, "0")}:${String(mm || "00").padStart(2, "0")}` : null; };
  const inicio = hora(m[1], m[2]), fin = hora(m[3], m[4]);
  if (!inicio || !fin || fin <= inicio) return null;
  return { inicio, fin };
}

// horas trabajadas = de la entrada a la salida, menos la comida (con un decimal)
export function horasTrabajadas(entrada, salida, comidaInicio, comidaFin) {
  if (!entrada || !salida) return "";
  const comida = comidaInicio && comidaFin ? minutos(comidaFin) - minutos(comidaInicio) : 0;
  const h = Math.max(0, (minutos(salida) - minutos(entrada) - comida) / 60);
  return String(Math.round(h * 10) / 10);
}

const ERRORES = {
  sin_maquina: "No tienes máquina asignada. Pide a la oficina que te la asigne y vuelve a escribirme.",
  sin_registro: "Hola 👋 Este número no está dado de alta como operador de MAQSOL. Pide a la oficina que lo registren.",
  repetido: "Tu número está registrado dos veces en la oficina. Avísales para que lo corrijan."
};
export const textoError = (e) => ERRORES[e] || e || "Algo falló. Intenta de nuevo en un momento.";

export async function procesar(msg, d) {
  const tel = msg.de;
  const decir = (t) => d.wa.texto(tel, t);
  const botones = (t, bs) => d.wa.botones(tel, t, bs);

  let op = await d.db.operador(tel);
  if (!op?.ok) return decir(textoError(op?.error || "sin_registro"));
  // su zona horaria (la que guardó la app con su celular); si no hay, Cancún. Las horas son las de SU zona.
  let zona = "";
  try { zona = d.db.zona ? await d.db.zona(op.id) : ""; } catch { /* sin zona guardada */ }
  zona = zonaValida(zona) || ZONA_BASE;
  const ahoraAqui = () => horaEn(zona);
  const zonaTexto = nombreZona(zona);

  // el estado de la plática es solo del día de hoy
  let est = (await d.db.estado(tel)) || {};
  if (est.fecha !== op.fechaISO) est = { fecha: op.fechaISO };
  // si ya marcó entrada (por ejemplo con el QR) y no se le preguntó, se deduce: con horómetro = maquinaria
  if (!est.modo && op.entrada) est.modo = op.horoEntrada ? "maquina" : "personal";
  const fijo = soloPersonal(op);
  if (fijo) est.modo = "personal";
  // empezar de nuevo la plática sin olvidar cómo viene hoy
  const reiniciar = (extra = {}) => { est = { fecha: op.fechaISO, modo: est.modo, ...extra }; };
  const guardar = () => d.db.guardarEstado(tel, est);
  const nombre = primerNombre(op.nombre);
  const texto = String(msg.texto || "").trim();
  const t = sinAcentos(texto);
  const boton = msg.boton || "";

  const preguntarModo = (encabezado = "") => {
    est.paso = "modo";
    return botones(`${encabezado}¿Cómo vienes hoy?`,
      [{ id: B.MODO_MAQ, title: "Operador maquinaria" }, { id: B.MODO_PER, title: "Personal operativo" }]);
  };

  // ya pasó la hora límite y no tiene acceso de soporte
  const avisoTarde = (estado) => {
    if (estado === "pendiente") return decir(`⏰ Ya le avisé a soporte que llegaste después de las ${hora12(HORA_LIMITE)}; en cuanto te dé acceso te aviso y me mandas la foto del horómetro.`);
    if (estado === "negado") return decir("Soporte no autorizó registrar tu entrada de hoy. Comunícate con la oficina.");
    return botones(`⏰ Ya pasó la hora de entrada (${hora12(HORA_LIMITE)}).\n\nPara registrar tu entrada necesitas que *soporte* te dé acceso.`,
      [{ id: B.SOPORTE, title: "📞 Contactar a soporte" }]);
  };

  const preguntaGeneral = (encabezado = "") => {
    est.paso = "pregunta"; est.datos = {};
    return botones(`${encabezado}¿Tu comida fue de 1:00 a 2:00 y no hubo ninguna incidencia?`,
      [{ id: B.NORMAL, title: "Sí, todo normal" }, { id: B.OTRA_COMIDA, title: "Otra hora de comida" }, { id: B.INCIDENCIA, title: "Hubo incidencia" }]);
  };
  // aviso al grupo de los jefes: nunca detiene la plática con el operador
  const avisarJefes = async (ev) => { if (!d.avisar) return; try { await d.avisar({ ...ev, op, zona: zonaTexto }); } catch (e) { console.error("Aviso a jefes:", e?.message || e); } };
  const preguntarTrabajos = () => { est.paso = "trabajos"; return decir("¿Qué hiciste hoy en la obra? Escríbelo en un mensaje."); };

  async function mandarPdf(reporte, botonCorregir = true, aJefes = false) {
    const archivos = await d.db.archivos(op.id, op.fechaISO);
    const pdf = await d.pdf(reporte, archivos);
    const pie = botonCorregir ? "Ya le llegó a la oficina. Si algo está mal, toca *Corregir*." : "";
    const caption = `📄 Reporte de operación *${reporte.folio}*\n${reporte.fecha} · ${reporte.horasTrabajadas || "0"} h trabajadas\n${pie}`.trim();
    const enviado = await d.wa.documento(tel, pdf, caption, botonCorregir && !op.confirmado ? [{ id: B.CORREGIR, title: "Corregir" }] : []);
    if (aJefes) await avisarJefes({ tipo: "reporte", reporte, pdf });
    return enviado;
  }

  async function terminarReporte() {
    const x = est.datos || {};
    const nuevo = !op.reporte; // si es una corrección no se repite la despedida
    const comidaInicio = x.comida ? x.comida.inicio : "13:00";
    const comidaFin = x.comida ? x.comida.fin : "14:00";
    const r = await d.db.guardarReporte(op.id, {
      inicioTrabajos: op.entrada, finJornada: op.salida, comidaInicio, comidaFin,
      horasTrabajadas: horasTrabajadas(op.entrada, op.salida, comidaInicio, comidaFin), tiempoExtra: "",
      horometroInicial: op.horoEntrada, horometroFinal: op.horoSalida,
      trabajos: x.trabajos || "", observaciones: x.incidencia ? "Incidencia: " + x.incidencia : "",
      fueraServicio: false, diesel: false, servicioMecanico: false, archivos: {}
    });
    if (!r?.ok) return decir(textoError(r?.error));
    reiniciar({ paso: "listo" });
    op = { ...op, reporte: r.reporte };
    const enviado = await mandarPdf(r.reporte, true, true);
    if (nuevo) await decir(cierreDelDia(op.fechaISO, nombre));
    return enviado;
  }

  // marcar entrada o salida con el número del horómetro (la foto ya se guardó)
  async function marcar(tipo, horo) {
    if (tipo === "salida" && op.horoEntrada && Number(horo) < Number(op.horoEntrada)) {
      est.paso = "salida_num";
      return decir(`El número (${horo}) es menor que el de tu entrada (${op.horoEntrada}). Revisa el horómetro y escribe el número correcto.`);
    }
    const fotoId = msg.imagenId || est.fotoId || "";
    const r = d.db.marcarEn ? await d.db.marcarEn(op.id, tipo, horo, { hora: ahoraAqui(), zona, origen: "telegram" }) : await d.db.marcar(op.id, tipo, horo);
    if (!r?.ok) { reiniciar(); return decir(textoError(r?.error)); }
    op = await d.db.operador(tel);
    await avisarJefes({ tipo, hora: r.hora, horometro: horo, fotoId, fueraHorario: tipo === "entrada" && aplicaHorario(op) && r.hora >= HORA_LIMITE });
    if (tipo === "entrada") {
      reiniciar();
      await decir(`✓ Entrada marcada a las *${hora12(r.hora)}*\n${op.equipo}${op.obra ? " · " + op.obra : ""}\nHorómetro: ${horo}\n\nAl terminar tu jornada mándame la *foto del horómetro* con el número escrito en el mensaje.`);
      return decir(`💪 ${fraseDelDia(op.fechaISO)}`);
    }
    return preguntaGeneral(`✓ Salida marcada a las *${hora12(r.hora)}* · horómetro ${horo}\n\nAhora tu reporte:\n`);
  }

  // operador de maquinaria: guarda la foto del horómetro y marca si ya trae el número
  async function fotoMaquina(tipo, imagenId, caption) {
    if (!op.equipoId) { est.modo = ""; return decir(`${textoError("sin_maquina")}\n\nSi hoy vienes como *personal operativo*, escríbeme *hola* y elige esa opción.`); }
    est.fotoId = imagenId;
    const foto = await d.media(imagenId);
    const g = foto ? await d.db.guardarFoto(op.id, tipo === "entrada" ? "fotoHoroInicial" : "fotoHoroFinal", foto) : { ok: false };
    const avisoFoto = g?.ok ? "" : "(No pude guardar la foto, pero sigo con tu registro.)\n";
    const horo = leerNumero(caption);
    if (horo) return await marcar(tipo, horo);
    est.paso = tipo + "_num";
    return decir(`${avisoFoto}📸 Recibí la foto. ¿Qué número marca el horómetro?`);
  }

  // personal operativo: con la foto de donde está se marca su entrada o salida (sin máquina ni reporte)
  async function fotoPersonal(tipo, imagenId) {
    const foto = await d.media(imagenId);
    if (foto) await d.db.guardarFoto(op.id, tipo === "entrada" ? "fotoLugarInicial" : "fotoLugarFinal", foto);
    const r = d.db.marcarPersonalEn ? await d.db.marcarPersonalEn(op.id, tipo, { hora: ahoraAqui(), zona, origen: "telegram" }) : await d.db.marcarPersonal(op.id, tipo);
    reiniciar();
    if (!r?.ok) return decir(textoError(r?.error));
    op = await d.db.operador(tel);
    await avisarJefes({ tipo, hora: r.hora, fotoId: imagenId, personal: true });
    if (tipo === "entrada") {
      await decir(`✓ Entrada marcada a las *${hora12(r.hora)}*\n\nAl terminar tu jornada mándame otra *foto* de donde estás para marcar tu *salida*.`);
      return decir(`💪 ${fraseDelDia(op.fechaISO)}`);
    }
    return decir(`✓ Salida marcada a las *${hora12(r.hora)}*\n\n${cierreDelDia(op.fechaISO, nombre)}`);
  }

  try {
    // ---- comandos que sirven en cualquier momento ----
    if (t === "cancelar" || t === "reiniciar") {
      reiniciar();
      if (!op.entrada && !fijo) est.modo = ""; // todavía no marca: puede volver a elegir cómo viene
      return decir("Listo, empezamos de nuevo. Escríbeme *hola* para ver cómo va tu día.");
    }
    if (boton === B.VER || /^(ver|mi)?\s*(reporte|pdf)$/.test(t)) {
      if (!op.reporte) return decir("Todavía no tienes reporte hoy. Se hace cuando marcas tu salida.");
      return mandarPdf(op.reporte, false);
    }
    if (msg.tipo === "audio") return decir("Todavía no puedo escuchar audios 🙏 Escríbelo, por favor.");

    // ---- su zona horaria: quien trabaja en otro estado registra con SU hora ----
    const ZONA_BOTON = { [B.ZONA_CANCUN]: "America/Cancun", [B.ZONA_CENTRO]: "America/Mexico_City", [B.ZONA_PACIFICO]: "America/Mazatlan" };
    if (ZONA_BOTON[boton] && d.db.guardarZona) {
      zona = ZONA_BOTON[boton];
      await d.db.guardarZona(op.id, zona);
      return decir(`✓ Listo. Tus registros van con la *${nombreZona(zona) || "hora de Cancún"}*: ahorita son las ${hora12(horaEn(zona))}`);
    }
    if (/^(\/)?(zona|zona horaria|mi hora|hora|cambiar hora|hora del centro)$/.test(t) && d.db.guardarZona) {
      return botones(`Tus registros van con la *${nombreZona(zona) || "hora de Cancún"}* (ahorita ${hora12(ahoraAqui())}).\n\n¿En qué hora estás trabajando?`, [
        { id: B.ZONA_CANCUN, title: "Cancún / Q. Roo" }, { id: B.ZONA_CENTRO, title: "Centro (CDMX)" }, { id: B.ZONA_PACIFICO, title: "Pacífico (Sinaloa)" }]);
    }

    // ---- llegó después de la hora límite: pide acceso a soporte ----
    if (boton === B.SOPORTE || t === "soporte" || t === "contactar a soporte") {
      if (op.entrada) return decir(`Ya marcaste tu entrada de hoy a las ${hora12(op.entrada)} ✓`);
      const falta = await permisoEntrada(op, ahoraAqui(), d.db);
      if (!falta) return decir("Puedes registrar tu entrada: mándame la *foto del horómetro* con el número.");
      if (falta !== "ninguno") return avisoTarde(falta);
      est.paso = "razon_tarde";
      return decir("Escribe en un mensaje *por qué llegaste tarde* y se lo mando a soporte.");
    }

    // ---- solicitar combustible: foto del tablero completo (donde se vea el nivel) → grupo de los jefes ----
    if (PIDE_COMBUSTIBLE.test(t)) {
      if (!op.equipoId) return decir("No tienes máquina asignada, así que no puedo pedir combustible. Avisa a la oficina.");
      if (est.paso !== "combustible") est.pasoAntes = est.paso || "";
      est.paso = "combustible";
      return decir("⛽ Mándame una *foto del tablero completo* donde se vea el *nivel de combustible*.\n\nSi quieres, escribe un comentario en el mensaje de la foto (ej. *queda 1/4*).\n\n(Para no pedirlo, escribe *cancelar*.)");
    }
    if (est.paso === "combustible") {
      if (msg.tipo !== "image") return decir("Mándame la *foto del tablero* donde se vea el nivel de combustible, o escribe *cancelar*.");
      await avisarJefes({ tipo: "combustible", hora: ahoraAqui(), fotoId: msg.imagenId, nota: String(msg.caption || "").trim().slice(0, 200) });
      est.paso = est.pasoAntes || ""; delete est.pasoAntes;
      return decir("✓ Tu solicitud de combustible ya le llegó a la oficina.");
    }

    // ---- foto del horómetro: marca entrada o salida según cómo va su día ----
    if (msg.tipo === "image") {
      if (op.confirmado) return decir("Tu día de hoy ya lo confirmó la oficina ✓");
      const tipo = !op.entrada ? "entrada" : !op.salida ? "salida" : null;
      if (!tipo) return decir("Ya marcaste tu entrada y tu salida de hoy ✓");
      if (tipo === "entrada") {
        const falta = await permisoEntrada(op, ahoraAqui(), d.db);
        if (falta) return avisoTarde(falta);
      }
      if (!est.modo) {
        // primero que diga cómo viene; la foto queda guardada para usarla en cuanto conteste
        est.fotoPend = { id: msg.imagenId, caption: msg.caption || "" };
        return preguntarModo("📸 Recibí tu foto. Antes dime:\n");
      }
      if (est.modo === "personal") return await fotoPersonal(tipo, msg.imagenId);
      return await fotoMaquina(tipo, msg.imagenId, msg.caption);
    }

    // ---- según el paso en que va ----
    switch (est.paso) {
      case "modo": {
        const modo = boton === B.MODO_MAQ || /maquin|^operador\b|^1$/.test(t) ? "maquina"
          : boton === B.MODO_PER || /personal|operativo|tecnic|ayudant|^2$/.test(t) ? "personal" : null;
        if (!modo) return preguntarModo("Toca uno de los botones 👇\n");
        const pend = est.fotoPend;
        est.modo = modo; est.paso = ""; delete est.fotoPend;
        const tipo = !op.entrada ? "entrada" : "salida";
        if (pend) return modo === "personal" ? await fotoPersonal(tipo, pend.id) : await fotoMaquina(tipo, pend.id, pend.caption);
        if (modo === "maquina" && !op.equipoId) { est.modo = ""; return decir(`${textoError("sin_maquina")}\n\nSi hoy vienes como *personal operativo*, escríbeme *hola* y elige esa opción.`); }
        if (modo === "personal") return decir(`Listo ✓ Para marcar tu *${tipo}* mándame una *foto* de donde estás trabajando.`);
        return decir(`Listo ✓ Hoy: ${op.equipo}${op.obra ? " · " + op.obra : ""}\n\nPara marcar tu *${tipo}* mándame la *foto del horómetro* con el número escrito en el mensaje de la foto.`);
      }
      case "entrada_num":
      case "salida_num": {
        const horo = leerNumero(texto);
        if (!horo) return decir("Escribe solo el número del horómetro, por ejemplo *5764.5*.");
        return await marcar(est.paso === "entrada_num" ? "entrada" : "salida", horo);
      }
      case "pregunta": {
        if (boton === B.NORMAL || /^(si|sí|todo normal|normal|ok)/.test(t)) {
          est.datos = { comida: { inicio: "13:00", fin: "14:00" }, incidencia: "" };
          return preguntarTrabajos();
        }
        if (boton === B.OTRA_COMIDA) { est.paso = "comida_hora"; return decir("¿De qué hora a qué hora fue tu comida? Ejemplo: *1:30 a 2:30*. Si no comiste, escribe *no comí*."); }
        if (boton === B.INCIDENCIA) { est.paso = "incidencia"; return decir("¿Qué pasó? Escríbelo en un mensaje."); }
        return preguntaGeneral(/^(hola|buen|que tal|reporte)/.test(t) ? "Te falta tu reporte de hoy:\n" : "Toca uno de los botones 👇\n");
      }
      case "comida_hora": {
        const c = leerComida(texto);
        if (!c) return decir("No entendí la hora. Escríbela así: *1:30 a 2:30*, o *no comí*.");
        est.datos = { ...est.datos, comida: c };
        if ("incidencia" in est.datos) return preguntarTrabajos();
        est.paso = "pregunta_incidencia";
        return botones("¿Hubo alguna incidencia en el día?", [{ id: B.SIN_INCIDENCIA, title: "No, ninguna" }, { id: B.INCIDENCIA, title: "Sí, hubo" }]);
      }
      case "pregunta_incidencia": {
        if (boton === B.SIN_INCIDENCIA || /^no/.test(t)) { est.datos = { ...est.datos, incidencia: "" }; return preguntarTrabajos(); }
        if (boton === B.INCIDENCIA || /^si/.test(t)) { est.paso = "incidencia"; return decir("¿Qué pasó? Escríbelo en un mensaje."); }
        return botones("Toca uno de los botones 👇\n¿Hubo alguna incidencia en el día?", [{ id: B.SIN_INCIDENCIA, title: "No, ninguna" }, { id: B.INCIDENCIA, title: "Sí, hubo" }]);
      }
      case "incidencia": {
        if (!texto) return decir("Escribe qué pasó en un mensaje.");
        est.datos = { ...est.datos, incidencia: texto.slice(0, 600) };
        if (est.datos.comida) return preguntarTrabajos();
        est.paso = "pregunta_comida";
        return botones("¿Tu comida fue de 1:00 a 2:00?", [{ id: B.COMIDA_OK, title: "Sí, de 1 a 2" }, { id: B.OTRA_COMIDA, title: "Otra hora" }]);
      }
      case "pregunta_comida": {
        if (boton === B.COMIDA_OK || /^si/.test(t)) { est.datos = { ...est.datos, comida: { inicio: "13:00", fin: "14:00" } }; return preguntarTrabajos(); }
        if (boton === B.OTRA_COMIDA || /^no/.test(t)) { est.paso = "comida_hora"; return decir("¿De qué hora a qué hora fue tu comida? Ejemplo: *1:30 a 2:30*. Si no comiste, escribe *no comí*."); }
        const c = leerComida(texto);
        if (c) { est.datos = { ...est.datos, comida: c }; return preguntarTrabajos(); }
        return botones("Toca uno de los botones 👇\n¿Tu comida fue de 1:00 a 2:00?", [{ id: B.COMIDA_OK, title: "Sí, de 1 a 2" }, { id: B.OTRA_COMIDA, title: "Otra hora" }]);
      }
      case "razon_tarde": {
        if (texto.length < 3) return decir("Escribe en un mensaje *por qué llegaste tarde*, o *cancelar*.");
        est.paso = "";
        const avisado = d.pedirSoporte ? await d.pedirSoporte({ op, razon: texto.slice(0, 300), hora: ahoraAqui(), zona: zonaTexto }) : false;
        return decir(avisado
          ? "✓ Listo, ya le mandé tu mensaje a soporte. En cuanto te dé acceso te aviso."
          : "No pude avisar a soporte. Llama a la oficina para que registren tu entrada.");
      }
      case "trabajos": {
        if (texto.length < 3) return decir("Escribe en un mensaje qué hiciste hoy en la obra.");
        est.datos = { ...est.datos, trabajos: texto.slice(0, 1500) };
        return await terminarReporte();
      }
      default: break;
    }

    // ---- corregir el reporte (desde el botón del PDF) ----
    if (boton === B.CORREGIR) {
      if (op.confirmado) return decir("La oficina ya confirmó tu día; ya no se puede corregir. Si algo está mal, avísales.");
      if (!op.salida) return decir("Primero marca tu salida.");
      return preguntaGeneral("Vamos de nuevo con tu reporte:\n");
    }

    // ---- cualquier otra cosa: cómo va su día ----
    if (op.confirmado) return op.reporte
      ? botones(`Hola ${nombre}. Tu día de hoy ya lo confirmó la oficina ✓`, [{ id: B.VER, title: "Ver mi reporte" }])
      : decir(`Hola ${nombre}. Tu día de hoy ya lo confirmó la oficina ✓`);
    if (!op.entrada) {
      const falta = await permisoEntrada(op, ahoraAqui(), d.db);
      if (falta) return avisoTarde(falta);
    }
    if (!op.entrada && !est.modo) return preguntarModo(`Hola ${nombre} 👋\n`);
    if (est.modo === "personal") {
      if (!op.entrada) return decir(`Hola ${nombre} 👋\nPara marcar tu *entrada* mándame una *foto* de donde estás trabajando.${fijo ? "" : "\n\n(¿Te equivocaste de opción? Escribe *cancelar*.)"}`);
      if (!op.salida) return decir(`Hola ${nombre}. Ya marcaste tu entrada a las ${hora12(op.entrada)} ✓\n\nAl terminar tu jornada mándame una *foto* de donde estás para marcar tu *salida*.`);
      return decir(`Hola ${nombre}. Ya marcaste tu entrada y tu salida de hoy ✓`);
    }
    if (!op.equipoId) return decir(`Hola ${nombre} 👋\n${textoError("sin_maquina")}\n\nSi hoy vienes como *personal operativo*, escribe *cancelar* y elige esa opción.`);
    if (!op.entrada) return decir(`Hola ${nombre} 👋\nHoy: ${op.equipo}${op.obra ? " · " + op.obra : ""}\n\nPara marcar tu *entrada* mándame la *foto del horómetro* con el número escrito en el mensaje de la foto.${PISTA_COMBUSTIBLE}`);
    if (!op.salida) return decir(`Hola ${nombre}. Ya marcaste tu entrada a las ${hora12(op.entrada)} ✓\n\nAl terminar tu jornada mándame la *foto del horómetro* con el número para marcar tu *salida*.${PISTA_COMBUSTIBLE}`);
    if (!op.reporte) return preguntaGeneral("Te falta tu reporte de hoy:\n");
    return botones(`Hola ${nombre}. Tu reporte de hoy es el *${op.reporte.folio}* ✓`, [{ id: B.VER, title: "Ver mi reporte" }, { id: B.CORREGIR, title: "Corregir" }]);
  } finally {
    await guardar();
  }
}

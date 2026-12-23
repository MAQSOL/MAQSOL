/* global process, Buffer */
// Portal "Soy operador" de la app (sin QR y sin correo): el operador entra con su usuario y su NIP
// (los mismos del QR) y solo puede marcar su entrada y su salida con la foto del horómetro, y hacer
// su reporte del día. Usa lo mismo que el bot de Telegram (la máquina que tiene asignada, las mismas
// funciones de Supabase) y avisa igual al grupo de los jefes.
//
// POST /api/operador  { accion, ... }   (después de entrar: encabezado Authorization: Bearer <token>)
//   entrar  { usuario, nip }                       → { ok, token, op }
//   estado                                         → { ok, op }
//   marcar  { horometro, foto }  (foto: data:image/jpeg;base64,...)  → { ok, op, hora }
//   reporte { comidaInicio, comidaFin, incidencia, trabajos }        → { ok, op, pdf (base64), nombrePdf }
//
// El token va firmado con una clave del servidor (OPERADOR_SECRET, o si no existe TELEGRAM_WEBHOOK_SECRET)
// y dura 30 días. Si dan de baja al operador o le quitan el usuario, deja de servir.
import crypto from "crypto";
import { crearDb } from "./_bot/conexiones.js";
import { tg, crearAvisoJefes, crearPedirSoporte } from "./_bot/telegram.js";
import { pdfReporteOperacion } from "./_bot/pdf.js";
import { leerNumero, horasTrabajadas, textoError, aplicaHorario, permisoEntrada, HORA_LIMITE, hora12 } from "./_bot/flujo.js";
import { ZONA_BASE, zonaValida, enZona, nombreZona } from "./_bot/zona.js";

export const config = { api: { bodyParser: { sizeLimit: "3mb" } }, maxDuration: 30 };

const DIAS_TOKEN = 30;
const clave = () => process.env.OPERADOR_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET || "";
const listo = () => !!(clave() && process.env.SUPABASE_SERVICE_ROLE_KEY);
const hmac = (txt) => crypto.createHmac("sha256", "operador:" + clave()).update(txt).digest("base64url");

function igual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
export function firmarToken(id, ahora = Date.now()) {
  const base = Buffer.from(JSON.stringify({ id, exp: ahora + DIAS_TOKEN * 864e5 })).toString("base64url");
  return base + "." + hmac(base);
}
export function leerToken(token, ahora = Date.now()) {
  const [base, firma] = String(token || "").split(".");
  if (!base || !firma || !igual(firma, hmac(base))) return null;
  try {
    const { id, exp } = JSON.parse(Buffer.from(base, "base64url").toString());
    return id && exp > ahora ? String(id) : null;
  } catch {
    return null;
  }
}

// lo que ve el operador de su día (sin nada de más)
const resumen = (op) => ({
  nombre: op.nombre, fecha: op.fecha, equipo: op.equipo || "", obra: op.obra || "", tieneMaquina: !!op.equipoId,
  entrada: op.entrada || "", salida: op.salida || "", horoEntrada: op.horoEntrada || "", horoSalida: op.horoSalida || "",
  confirmado: !!op.confirmado, supervisor: op.supervisor || "",
  reporte: op.reporte ? { folio: op.reporte.folio || "", horasTrabajadas: op.reporte.horasTrabajadas || "" } : null,
});

const FOTO_OK = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const FIRMA_OK = (f) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(f || "")) && String(f).length <= 120000;
// fecha (AAAA-MM-DD) y hora (HH:MM) de Cancún de un momento (para los de otra zona se usa enZona)
export function enCancun(fecha) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Cancun", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(fecha).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
const hora = (h) => /^\d{2}:\d{2}$/.test(String(h || "")) ? h : "";

export async function atenderOperador(cuerpo, token, d) {
  const accion = String(cuerpo?.accion || "");

  if (accion === "entrar") {
    const usuario = String(cuerpo.usuario || "").trim().toLowerCase().replace(/^@/, "");
    const nip = String(cuerpo.nip || "").trim();
    if (!usuario || !/^\d{4}$/.test(nip)) return { status: 400, json: { ok: false, error: "Escribe tu usuario y tu NIP de 4 números." } };
    const r = await d.db.entrarUsuario(usuario, nip);
    if (!r?.ok) return { status: 401, json: { ok: false, error: r?.error || "Usuario o NIP incorrecto" } };
    const op = await d.db.operador("col:" + r.id);
    if (!op?.ok) return { status: 401, json: { ok: false, error: textoError(op?.error) } };
    const zonaCel = zonaValida(cuerpo.zona);
    if (zonaCel) { try { await d.db.guardarZona(r.id, zonaCel); } catch (e) { console.error("Zona:", e?.message || e); } }
    return { status: 200, json: { ok: true, token: firmarToken(r.id), op: resumen(op) } };
  }

  const id = leerToken(token);
  if (!id) return { status: 401, json: { ok: false, salir: true, error: "Tu sesión terminó. Entra otra vez con tu usuario y NIP." } };
  const quien = "col:" + id;
  let op = await d.db.operador(quien);
  if (!op?.ok) return { status: 401, json: { ok: false, salir: true, error: "Ya no estás dado de alta como operador. Avisa a la oficina." } };
  // su zona horaria: la del celular (si cambió se guarda), o la última guardada, o Cancún
  const zonaCel = zonaValida(cuerpo.zona);
  let zona = "";
  try { zona = await d.db.zona(id); } catch { /* sin zona guardada */ }
  if (zonaCel && zonaCel !== zona) { try { await d.db.guardarZona(id, zonaCel); } catch (e) { console.error("Zona:", e?.message || e); } }
  zona = zonaCel || zonaValida(zona) || ZONA_BASE;
  const ahoraAqui = () => enZona(new Date(), zona).hora;
  const zonaTexto = nombreZona(zona);
  const avisar = crearAvisoJefes(d);
  const avisarJefes = async (ev) => { try { await avisar({ ...ev, op, zona: zonaTexto }); } catch (e) { console.error("Aviso a jefes:", e?.message || e); } };

  // su día + si ya pasó la hora límite de entrada y cómo va su permiso de soporte
  const conPermiso = async (o) => ({ ...resumen(o), horaLimite: HORA_LIMITE, horario: aplicaHorario(o),
    permiso: !o.entrada && !o.confirmado ? await permisoEntrada(o, ahoraAqui(), d.db) : "" });

  if (accion === "estado") return { status: 200, json: { ok: true, op: await conPermiso(op) } };

  // llegó después de la hora límite: le manda a soporte la razón (solo a soporte, no al grupo)
  if (accion === "soporte") {
    if (op.entrada) return { status: 409, json: { ok: false, error: "Ya registraste tu entrada de hoy ✓" } };
    const falta = await permisoEntrada(op, ahoraAqui(), d.db);
    if (!falta) return { status: 409, json: { ok: false, error: "Todavía puedes registrar tu entrada.", op: await conPermiso(op) } };
    if (falta !== "ninguno") return { status: 409, json: { ok: false, error: falta === "pendiente" ? "Ya le avisaste a soporte; espera a que te dé acceso." : "Soporte no autorizó registrar tu entrada de hoy.", op: await conPermiso(op) } };
    const razon = String(cuerpo.razon || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (razon.length < 3) return { status: 400, json: { ok: false, error: "Escribe por qué llegaste tarde." } };
    const avisado = await crearPedirSoporte(d, "", true)({ op, razon, hora: ahoraAqui(), zona: zonaTexto });
    if (!avisado) return { status: 409, json: { ok: false, error: "No hay soporte configurado. Llama a la oficina para que registren tu entrada." } };
    return { status: 200, json: { ok: true, op: await conPermiso(op) } };
  }

  // solicitar combustible: foto del tablero completo (donde se vea el nivel) → grupo de los jefes
  if (accion === "combustible") {
    if (!op.equipoId) return { status: 409, json: { ok: false, error: "No tienes máquina asignada. Avisa a la oficina." } };
    const foto = String(cuerpo.foto || "");
    if (!FOTO_OK.test(foto)) return { status: 400, json: { ok: false, error: "Falta la foto del tablero." } };
    const nota = String(cuerpo.nota || "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!(await d.db.grupoJefes())) return { status: 409, json: { ok: false, error: "La oficina todavía no activa el grupo de avisos. Llámales para pedir el combustible." } };
    // guardada sin señal: se dice a qué hora la pidió
    let pidio = "", pidioFecha = "";
    const cuando = cuerpo.cuando ? new Date(cuerpo.cuando) : null;
    if (cuando && !Number.isNaN(cuando.getTime()) && (Date.now() - cuando.getTime()) / 60000 > 3) {
      const c = enZona(cuando, zona);
      pidio = c.hora;
      if (c.fecha !== op.fechaISO) pidioFecha = c.fecha.split("-").reverse().join("/");
    }
    const ahora = ahoraAqui();
    // si el aviso falla, error 502: la app lo guarda y lo vuelve a intentar
    try { await avisar({ tipo: "combustible", hora: ahora, fotoDataUrl: foto, nota, pidio, pidioFecha, op, zona: zonaTexto }); }
    catch (e) { console.error("Combustible:", e?.message || e); return { status: 502, json: { ok: false, error: "No se pudo avisar a la oficina. Intenta otra vez." } }; }
    return { status: 200, json: { ok: true, hora: ahora, op: resumen(op) } };
  }

  if (accion === "marcar") {
    if (op.confirmado) return { status: 409, json: { ok: false, error: "Tu día de hoy ya lo confirmó la oficina ✓" } };
    const tipo = !op.entrada ? "entrada" : !op.salida ? "salida" : null;
    // marca guardada SIN SEÑAL en el celular: trae la hora en que tocó "Marcar" (solo del mismo día)
    let horaCelular = "";
    if (cuerpo.cuando) {
      const cuando = new Date(cuerpo.cuando);
      if (Number.isNaN(cuando.getTime())) return { status: 400, json: { ok: false, error: "Hora no válida." } };
      const c = { fecha: enCancun(cuando).fecha, hora: enZona(cuando, zona).hora }; // el día va con Cancún (como en Supabase)
      const nombreTipo = cuerpo.tipo === "salida" ? "salida" : "entrada";
      if (c.fecha !== op.fechaISO) return { status: 409, json: { ok: false, error: `Tu ${nombreTipo} guardada sin señal era de otro día (${c.fecha.split("-").reverse().join("/")}); ya no se puede enviar. Avisa a la oficina.` } };
      const minutos = (Date.now() - cuando.getTime()) / 60000;
      if (minutos < -5) return { status: 400, json: { ok: false, error: "La hora de tu celular está adelantada. Revísala." } };
      if (minutos > 3) horaCelular = c.hora;
      if (cuerpo.tipo && cuerpo.tipo !== tipo) return { status: 409, json: { ok: false, error: `Tu ${nombreTipo} de hoy ya estaba marcada.` } };
    }
    if (!tipo) return { status: 409, json: { ok: false, error: "Ya marcaste tu entrada y tu salida de hoy ✓" } };
    // hora límite de entrada (con la hora del celular si la guardó sin señal)
    const horaRef = horaCelular || ahoraAqui();
    if (tipo === "entrada") {
      const falta = await permisoEntrada(op, horaRef, d.db);
      if (falta) return { status: 403, json: { ok: false, tarde: true, permiso: falta, op: await conPermiso(op),
        error: `Ya pasó la hora de entrada (${hora12(HORA_LIMITE)}). Para registrar tu entrada pide acceso a soporte.` } };
    }
    if (!op.equipoId) return { status: 409, json: { ok: false, error: "No tienes máquina asignada. Pide a la oficina que te la asigne. Si hoy vienes como personal operativo (sin máquina), registra tu entrada y salida con el bot de Telegram." } };
    const horo = leerNumero(cuerpo.horometro);
    if (!horo) return { status: 400, json: { ok: false, error: "Escribe el número del horómetro, por ejemplo 5764.5" } };
    if (tipo === "salida" && op.horoEntrada && Number(horo) < Number(op.horoEntrada)) {
      return { status: 400, json: { ok: false, error: `El número (${horo}) es menor que el de tu entrada (${op.horoEntrada}). Revisa el horómetro.` } };
    }
    const foto = String(cuerpo.foto || "");
    if (!FOTO_OK.test(foto)) return { status: 400, json: { ok: false, error: "Falta la foto del horómetro." } };
    const g = await d.db.guardarFoto(op.id, tipo === "entrada" ? "fotoHoroInicial" : "fotoHoroFinal", foto);
    if (!g?.ok) return { status: 400, json: { ok: false, error: g?.error || "No se pudo guardar la foto." } };
    // con la hora de SU zona (la del celular): si guardó sin señal, la hora en que tocó "Marcar"
    const r = await d.db.marcarEn(op.id, tipo, horo, { hora: horaRef, zona, sinSenal: !!horaCelular, origen: "app" });
    if (!r?.ok) return { status: 400, json: { ok: false, error: textoError(r?.error) } };
    op = await d.db.operador(quien);
    await avisarJefes({ tipo, hora: r.hora, horometro: horo, fotoDataUrl: foto, sinSenal: !!horaCelular, llego: r.llego || "",
      fueraHorario: tipo === "entrada" && aplicaHorario(op) && horaRef >= HORA_LIMITE });
    return { status: 200, json: { ok: true, tipo, hora: r.hora, op: resumen(op) } };
  }

  if (accion === "reporte") {
    if (op.confirmado) return { status: 409, json: { ok: false, error: "Tu día de hoy ya lo confirmó la oficina; ya no se puede cambiar." } };
    if (!op.salida) return { status: 409, json: { ok: false, error: "Primero marca tu salida." } };
    const trabajos = String(cuerpo.trabajos || "").trim().slice(0, 1500);
    if (trabajos.length < 3) return { status: 400, json: { ok: false, error: "Escribe qué hiciste hoy en la obra." } };
    const comidaInicio = hora(cuerpo.comidaInicio), comidaFin = hora(cuerpo.comidaFin);
    if ((comidaInicio || comidaFin) && !(comidaInicio && comidaFin && comidaFin > comidaInicio)) {
      return { status: 400, json: { ok: false, error: "Revisa la hora de tu comida." } };
    }
    const incidencia = String(cuerpo.incidencia || "").trim().slice(0, 600);
    // firmas del operador y del supervisor de obra (con su nombre), igual que el reporte del QR
    const supervisor = String(cuerpo.supervisor || "").trim().slice(0, 120);
    if (!FIRMA_OK(cuerpo.firmaOperador)) return { status: 400, json: { ok: false, error: "Falta tu firma (o pesa demasiado). Fírmala otra vez." } };
    if (supervisor.length < 3) return { status: 400, json: { ok: false, error: "Escribe el nombre de tu supervisor." } };
    if (!FIRMA_OK(cuerpo.firmaSupervisor)) return { status: 400, json: { ok: false, error: "Falta la firma de tu supervisor (o pesa demasiado)." } };
    const r = await d.db.guardarReporte(op.id, {
      inicioTrabajos: op.entrada, finJornada: op.salida, comidaInicio, comidaFin,
      horasTrabajadas: horasTrabajadas(op.entrada, op.salida, comidaInicio, comidaFin), tiempoExtra: "",
      horometroInicial: op.horoEntrada, horometroFinal: op.horoSalida,
      trabajos, observaciones: incidencia ? "Incidencia: " + incidencia : "",
      fueraServicio: false, diesel: false, servicioMecanico: false, encargado: supervisor,
      archivos: { firmaOperador: cuerpo.firmaOperador, firmaSupervisor: cuerpo.firmaSupervisor }
    });
    if (!r?.ok) return { status: 400, json: { ok: false, error: textoError(r?.error) } };
    op = { ...op, reporte: r.reporte };
    const pdf = await d.pdf(r.reporte, await d.db.archivos(op.id, op.fechaISO));
    await avisarJefes({ tipo: "reporte", reporte: r.reporte, pdf });
    return { status: 200, json: { ok: true, op: resumen(op), nombrePdf: pdf.nombre, pdf: Buffer.from(pdf.bytes).toString("base64") } };
  }

  return { status: 400, json: { ok: false, error: "Acción no válida." } };
}

export default async function handler(req, res) {
  if (!listo()) return res.status(503).json({ ok: false, error: "El portal de operadores todavía no está configurado." });
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Solo POST." });
  let cuerpo = req.body;
  if (typeof cuerpo === "string") { try { cuerpo = JSON.parse(cuerpo); } catch { cuerpo = {}; } }
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try {
    const r = await atenderOperador(cuerpo || {}, token, { db: crearDb(), tg, pdf: pdfReporteOperacion });
    return res.status(r.status).json(r.json);
  } catch (e) {
    console.error("Portal operador:", e?.message || e);
    return res.status(500).json({ ok: false, error: "Algo falló de nuestro lado. Intenta de nuevo en un momento." });
  }
}

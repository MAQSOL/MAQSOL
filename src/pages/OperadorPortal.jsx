// "Soy operador": entra con su usuario y su NIP (los del QR), sin correo y sin escanear el QR.
// Solo puede marcar su entrada y su salida (foto del horómetro + número) y hacer su reporte del día,
// igual que con el bot de Telegram. Lo hace api/operador.js con la máquina que tiene asignada.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fraseDelDia, cierreDelDia } from "../utils/frasesOperador";
import FirmaPad from "../components/FirmaPad";
import DescargarApp from "../components/DescargarApp";
import { IconoCasco } from "../components/Icons";
import logo from "../assets/logo.png";

const CLAVE = "maqsol_operador_token";
const ROJO = "#8F1D2C";

const campo = { width: "100%", padding: "12px", border: "2px solid #222", borderRadius: 0, fontSize: 16, boxSizing: "border-box", fontFamily: "inherit", outline: "none" };
const etiqueta = { fontSize: 11, fontWeight: 700, color: "#444", letterSpacing: 0.5, display: "block", marginBottom: 5 };
const botonGrande = (fondo = ROJO) => ({ background: fondo, color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "14px", fontWeight: 800, fontSize: 16, cursor: "pointer", letterSpacing: 0.5, boxShadow: "4px 4px 0 #111", fontFamily: "inherit", width: "100%" });

const hora12 = (h) => {
  const [hh, mm] = String(h || "").split(":").map(Number);
  if (Number.isNaN(hh)) return h || "";
  return `${hh % 12 || 12}:${String(mm || 0).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
};

// la foto del celular pesa mucho: se achica a 960 px y calidad 60% antes de mandarla (pesa ~1/3; el número del horómetro se sigue leyendo)
function achicarFoto(file, max = 960, calidad = 0.6) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = reject;
    lector.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", calidad));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(file);
  });
}

// sin señal la foto se guarda más chica (800 px) para que quepan más en el celular; el número se sigue leyendo
function achicarDataUrl(src, max = 800, calidad = 0.6) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const r = c.toDataURL("image/jpeg", calidad);
      ok(r.length < src.length ? r : src);
    };
    img.onerror = () => ok(src);
    img.src = src;
  });
}

// sinRed: no hubo señal (o el servidor falló): se puede volver a intentar más tarde.
// servidor: sí hubo señal pero el servidor falló (cuenta como intento; si se repite se le avisa al administrador)
// zona horaria del celular (ej. "America/Mexico_City"): el servidor registra la hora de SU zona,
// así quien trabaja en otro estado marca con su hora y no con la de Cancún
const zonaCelular = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };

async function llamar(cuerpo, token) {
  let r;
  try {
    r = await fetch("/api/operador", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify({ ...cuerpo, zona: zonaCelular() }),
    });
  } catch {
    return { ok: false, sinRed: true, error: "Sin señal." };
  }
  if (r.status >= 500 && r.status !== 503) return { ok: false, sinRed: true, servidor: true, error: `El servidor no respondió (error ${r.status}).` };
  return r.json().catch(() => r.status >= 400
    ? { ok: false, error: `El servidor no lo aceptó (error ${r.status}).` }
    : { ok: false, sinRed: true, error: "No hay conexión con el servidor." });
}

// ---- lo que se hizo SIN SEÑAL se guarda en el celular y se manda solo cuando vuelve la señal ----
// Cada pendiente lleva el token de quien lo hizo (si otro entra en el mismo celular, no se mezcla)
// y "cuando": la hora del celular en que tocó el botón (la oficina la ve marcada como "sin señal").
const PEND = "maqsol_operador_pendientes";
const OPGUARDADO = "maqsol_operador_dia";
const idDe = (tk) => { try { return JSON.parse(atob(String(tk || "").split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).id || ""; } catch { return ""; } };
const mismo = (a, b) => !!a && !!b && idDe(a) === idDe(b);
// Lo que no cabe en el celular (lleno, o Chrome no deja guardar) se queda en la memoria de la app
// mientras esté abierta y se manda igual en cuanto haya señal.
let enMemoria = [];
// si Chrome no deja guardar nada, la sesión sirve mientras la app esté abierta
const tokenGuardado = () => { try { return localStorage.getItem(CLAVE) || ""; } catch { return ""; } };
const leerGuardado = () => { try { return JSON.parse(localStorage.getItem(PEND) || "[]"); } catch { return []; } };
const leerPend = () => [...leerGuardado(), ...enMemoria].sort((a, b) => String(a.id).localeCompare(String(b.id)));
// guarda la lista en el celular; lo que no quepa (lo más nuevo) se queda en memoria. true = todo quedó en el celular
const guardarPend = (l) => {
  for (let n = l.length; n >= 0; n--) {
    try { localStorage.setItem(PEND, JSON.stringify(l.slice(0, n))); enMemoria = l.slice(n); return n === l.length; } catch { /* no cabe */ }
  }
  enMemoria = l;
  return false;
};
// por qué no se pudo guardar: "bloqueado" (Chrome no deja guardar nada) o "sin_espacio"
const causaGuardado = () => {
  try { localStorage.setItem("maqsol_prueba", "1"); localStorage.removeItem("maqsol_prueba"); return "sin_espacio"; }
  catch (e) { return e?.name === "QuotaExceededError" || /quota/i.test(e?.message || "") ? "sin_espacio" : "bloqueado"; }
};
const usadoPagina = () => {
  try { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ""; n += (k.length + (localStorage.getItem(k) || "").length) * 2; } return n; } catch { return 0; }
};
const libreCelular = async () => { try { const e = await navigator.storage?.estimate?.(); return e ? Math.max(0, (e.quota || 0) - (e.usage || 0)) : 0; } catch { return 0; } };
// sin entrada no hay salida, y el reporte va después de la salida: eso sí espera; lo demás no se bloquea entre sí
const DEPENDE = { salida: ["entrada"], reporte: ["entrada", "salida"] };
// avisos al administrador del bot (en privado): esperan señal; cada uno se manda una vez por sesión de la app
let avisosPend = [];
let mandandoAvisos = false;
const yaAvisado = new Set();
const hoyTexto = () => new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" });
const horaDe = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
// el día guardado sirve sin señal; si ya es otro día, se empieza en blanco (con su máquina y obra)
function diaGuardado(token) {
  try {
    const g = JSON.parse(localStorage.getItem(OPGUARDADO) || "null");
    if (!g || !mismo(g.token, token)) return null;
    if (g.op.fecha === hoyTexto()) return g.op;
    return { ...g.op, fecha: hoyTexto(), entrada: "", salida: "", horoEntrada: "", horoSalida: "", confirmado: false, reporte: null, permiso: "" };
  } catch { return null; }
}

// ¿ya hay una versión nueva publicada? (la app instalada en el celular puede quedarse abierta días con la vieja)
const versionActual = () => (document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute("src") || "").replace(/^.*\//, "");
async function hayVersionNueva() {
  const actual = versionActual();
  if (!actual || !navigator.onLine) return false;
  try {
    const html = await (await fetch("/index.html", { cache: "no-store" })).text();
    const nueva = (html.match(/\/assets\/(index-[^"']+\.js)/) || [])[1];
    return !!nueva && nueva !== actual;
  } catch { return false; }
}

function descargarPdf(base64, nombre) {
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre || "reporte.pdf";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// la firma se achica (máx. 600 px de ancho) para que pese poco
function achicarFirma(png) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const esc = Math.min(1, 600 / img.width);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * esc)); c.height = Math.max(1, Math.round(img.height * esc));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      ok(c.toDataURL("image/png"));
    };
    img.onerror = () => ok(png);
    img.src = png;
  });
}

export default function OperadorPortal() {
  const navigate = useNavigate();
  const [token, setToken] = useState(tokenGuardado);
  const [op, setOp] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  // entrar
  const [usuario, setUsuario] = useState("");
  const [nip, setNip] = useState("");
  // marcar
  const [foto, setFoto] = useState("");
  // solicitar combustible
  const [comb, setComb] = useState(false);
  const [fotoComb, setFotoComb] = useState("");
  const [notaComb, setNotaComb] = useState("");
  const entradaComb = useRef(null);
  const [horo, setHoro] = useState("");
  const entradaFoto = useRef(null);
  // reporte
  const [comida, setComida] = useState("normal"); // normal | otra | no
  const [comidaInicio, setComidaInicio] = useState("13:00");
  const [comidaFin, setComidaFin] = useState("14:00");
  const [incidencia, setIncidencia] = useState("");
  const [trabajos, setTrabajos] = useState("");
  const [paso, setPaso] = useState(1); // preguntas del reporte, una por una (como el bot): 1 comida, 2 incidencia, 3 trabajos
  const [hayIncidencia, setHayIncidencia] = useState(null);
  const [firmaOp, setFirmaOp] = useState("");
  const [firmaSup, setFirmaSup] = useState("");
  const [supervisor, setSupervisor] = useState("");
  const [firmando, setFirmando] = useState(null); // "op" | "sup"
  const [pdf, setPdf] = useState(null);
  const [pendientes, setPendientes] = useState(() => leerPend().filter((p) => mismo(p.token, tokenGuardado())).length);
  const [sinSenal, setSinSenal] = useState(false);
  const [actualizar, setActualizar] = useState(false);
  const [frase, setFrase] = useState("");
  const [razonTarde, setRazonTarde] = useState("");
  const fechaHoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  // al abrir la app (o volver a ella) revisa si hay versión nueva: si no está a medio llenar algo, se recarga sola
  const aMedias = useRef(false);
  const llenando = !!(foto || horo || trabajos || incidencia || firmaOp || firmaSup || paso > 1 || fotoComb || notaComb);
  useEffect(() => { aMedias.current = llenando; }, [llenando]);
  useEffect(() => {
    const revisar = async () => {
      if (document.visibilityState !== "visible" || !(await hayVersionNueva())) return;
      if (aMedias.current || enMemoria.length) setActualizar(true); else window.location.reload();
    };
    revisar();
    document.addEventListener("visibilitychange", revisar);
    return () => document.removeEventListener("visibilitychange", revisar);
  }, []);

  const ponerOp = (o) => setOp(o);
  // su día (lo del servidor y lo marcado sin señal) se guarda en el celular para poder abrir sin señal
  useEffect(() => {
    if (op && token) try { localStorage.setItem(OPGUARDADO, JSON.stringify({ token, op })); } catch { /* sin espacio */ }
  }, [op, token]);

  // avisa al administrador del bot (en privado) de un problema en este celular; si no hay señal, espera
  const mandarAvisos = async () => {
    if (mandandoAvisos || !token) return;
    mandandoAvisos = true;
    try {
      while (avisosPend.length) {
        const j = await llamar({ accion: "diagnostico", ...avisosPend[0] }, token);
        if (j.sinRed) break;
        avisosPend = avisosPend.slice(1);
      }
    } finally { mandandoAvisos = false; }
  };
  const avisarAdmin = (problema, detalle = {}) => {
    const llave = problema + ":" + (detalle.item || "");
    if (yaAvisado.has(llave)) return;
    yaAvisado.add(llave);
    avisosPend = [...avisosPend, { problema, detalle }];
    mandarAvisos();
  };
  const misPend = () => leerPend().filter((p) => mismo(p.token, token));

  // manda lo guardado, en orden. Lo que el servidor no pudo recibir se queda y se reintenta, pero NO detiene
  // lo demás: solo espera lo que depende de ello (la salida espera a la entrada; el reporte, a la salida).
  const enviandoP = useRef(null);
  const vueltaSinRed = useRef(false); // la última vuelta se detuvo por falta de señal (y no por el servidor)
  const enviarPendientes = () => {
    if (!token) return Promise.resolve();
    if (!enviandoP.current) enviandoP.current = enviarTodo().finally(() => { enviandoP.current = null; });
    return enviandoP.current;
  };
  const enviarTodo = async () => {
    let mandados = 0, sinRedAhora = false;
    const errores = [];
    const atorados = new Set();
    for (const p of misPend()) {
      if ((DEPENDE[p.que] || []).some((q) => atorados.has(q))) { atorados.add(p.que); continue; }
      const j = await llamar(p.cuerpo, p.token);
      if (j.sinRed && !j.servidor) { sinRedAhora = true; break; } // sin señal: se intenta después
      setSinSenal(false);
      if (j.sinRed || j.faltaEntrada) {
        // el servidor falló (o la salida espera a que la oficina registre la entrada): se queda y se reintenta
        const intentos = (p.intentos || 0) + 1;
        guardarPend(leerPend().map((x) => (x.id === p.id ? { ...x, intentos } : x)));
        atorados.add(p.que);
        if (intentos >= 3 || j.faltaEntrada) avisarAdmin("atorado", { item: p.id, que: p.que, cuando: p.cuerpo?.cuando, intentos, error: j.error, faltaEntrada: !!j.faltaEntrada, pendientes: misPend().length });
        continue;
      }
      if (j.salir) { errores.push(`No se pudo enviar tu ${p.que}: ${j.error || "error"}`); break; } // se queda para cuando vuelva a entrar
      guardarPend(leerPend().filter((x) => x.id !== p.id));
      if (j.op) ponerOp(j.op);
      if (j.ok) {
        mandados++;
        if (j.pdf) setPdf({ base64: j.pdf, nombre: j.nombrePdf });
      } else if (!/ya estaba marcada/i.test(j.error || "")) { // "ya estaba marcada": la oficina ya la registró
        errores.push(`No se pudo enviar tu ${p.que}: ${j.error || "error"}`);
        atorados.add(p.que);
        avisarAdmin("descartado", { item: p.id, que: p.que, cuando: p.cuerpo?.cuando, error: j.error });
      }
    }
    vueltaSinRed.current = sinRedAhora;
    setPendientes(misPend().length);
    if (sinRedAhora) setSinSenal(true);
    if (errores.length) setError(errores.join("\n"));
    if (mandados && !misPend().length) setAviso("✓ Ya hay señal: se envió todo lo que tenías guardado.");
    if (!sinRedAhora) mandarAvisos();
  };

  // guarda algo para mandarlo después (la foto más chica). Si no cabe en el celular se queda en la app
  // mientras esté abierta y se le avisa al administrador. Regresa true si quedó guardado en el celular.
  const guardarParaDespues = async (que, cuerpo, servidor = false) => {
    const c = cuerpo.foto ? { ...cuerpo, foto: await achicarDataUrl(cuerpo.foto) } : cuerpo;
    const enCelular = guardarPend([...leerPend(), { id: Date.now() + "-" + Math.random().toString(36).slice(2, 6), token, que, cuerpo: c }]);
    setPendientes(misPend().length);
    setSinSenal(!servidor);
    if (!enCelular) avisarAdmin(causaGuardado(), { pendientes: misPend().length, usado: usadoPagina(), libre: await libreCelular() });
    return enCelular;
  };
  // aviso al operador de que algo quedó guardado para mandarse después
  const textoGuardado = (lo, enCelular, servidor) => {
    const por = servidor ? "El servidor no respondió" : "📴 Sin señal";
    return enCelular
      ? `${por}: guardé en el celular ${lo}; se manda en automático cuando ${servidor ? "se pueda" : "haya señal"}.`
      : `${por} y tu celular ya no tiene espacio: ${lo} se queda en la app. No la cierres hasta que se mande.`;
  };

  // antes de mandar algo nuevo se manda lo guardado; lo nuevo solo espera si depende de algo que sigue
  // guardado (sin entrada no hay salida). Si no, se manda directo aunque haya otras cosas pendientes.
  const mandarOGuardar = async (que, cuerpo) => {
    if (misPend().length) await enviarPendientes();
    const dep = DEPENDE[que] || [];
    if (misPend().some((p) => dep.includes(p.que))) return { ok: false, sinRed: true, servidor: !vueltaSinRed.current };
    return llamar(cuerpo, token);
  };

  // si hay cosas que solo están en la app (no cupieron en el celular), avisa antes de cerrarla
  useEffect(() => {
    const avisar = (e) => { if (enMemoria.length) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, []);

  useEffect(() => {
    if (!token) return;
    const alVolver = () => enviarPendientes();
    window.addEventListener("online", alVolver);
    const cada = setInterval(() => { if (leerPend().some((p) => mismo(p.token, token))) enviarPendientes(); }, 30000);
    return () => { window.removeEventListener("online", alVolver); clearInterval(cada); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!token || op?.permiso !== "pendiente") return;
    const cada = setInterval(() => {
      llamar({ accion: "estado" }, token).then((j) => {
        if (!j.ok || !j.op) return;
        setOp(j.op);
        if (!j.op.permiso) setAviso("✓ Soporte te dio acceso. Ya puedes registrar tu entrada.");
      });
    }, 20000);
    return () => clearInterval(cada);
  }, [token, op?.permiso]);

  const salir = (mensaje = "") => {
    if (!mensaje && leerPend().some((p) => mismo(p.token, token)) &&
      !window.confirm("Tienes cosas guardadas sin enviar. Se enviarán cuando vuelvas a entrar con TU usuario. ¿Salir?")) return;
    try { localStorage.removeItem(CLAVE); } catch { /* Chrome no deja guardar */ }
    setToken(""); setOp(null); setPdf(null); setFoto(""); setHoro(""); setAviso(""); setTrabajos(""); setIncidencia(""); setPaso(1); setHayIncidencia(null); setComida("normal"); setFirmaOp(""); setFirmaSup(""); setSupervisor("");
    setComb(false); setFotoComb(""); setNotaComb(""); setFrase("");
    setError(mensaje);
  };

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    // primero se manda lo que haya quedado pendiente y luego se pide cómo va su día
    Promise.resolve().then(() => enviarPendientes()).then(() => llamar({ accion: "estado" }, token)).then((j) => {
      if (!vivo) return;
      if (j.ok) {
        setSinSenal(false);
        // si algo sigue pendiente, lo del celular va más adelantado que lo del servidor
        if (!leerPend().some((p) => mismo(p.token, token))) ponerOp(j.op);
        else setOp((o) => o || diaGuardado(token) || j.op);
      } else if (j.salir) salir(j.error);
      else if (j.sinRed) {
        setSinSenal(true);
        const g = diaGuardado(token);
        if (g) setOp(g); else setError("Sin señal. Para la primera vez necesitas internet.");
      } else setError(j.error || "No se pudo cargar tu día.");
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const entrar = async (e) => {
    e.preventDefault();
    setError(""); setOcupado(true);
    const j = await llamar({ accion: "entrar", usuario, nip });
    setOcupado(false);
    if (!j.ok) return setError(j.error || "Usuario o NIP incorrecto");
    try { localStorage.setItem(CLAVE, j.token); } catch { /* Chrome no deja guardar: sirve mientras la app esté abierta */ }
    setNip("");
    ponerOp(j.op);
    setToken(j.token);
    setPendientes(leerPend().filter((p) => mismo(p.token, j.token)).length);
  };

  const elegirFoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setFoto(await achicarFoto(f)); setError(""); } catch { setError("No se pudo leer la foto. Tómala otra vez."); }
  };

  const elegirFotoComb = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setFotoComb(await achicarFoto(f)); setError(""); } catch { setError("No se pudo leer la foto. Tómala otra vez."); }
  };

  // ⛽ foto del tablero completo (donde se vea el nivel) → le llega a la oficina por el grupo de los jefes
  const pedirCombustible = async () => {
    setError(""); setAviso("");
    if (!fotoComb) return setError("Toma la foto del tablero completo donde se vea el nivel de combustible.");
    const cuerpo = { accion: "combustible", foto: fotoComb, nota: notaComb.trim(), cuando: new Date().toISOString() };
    setOcupado(true);
    const j = await mandarOGuardar("solicitud de combustible", cuerpo);
    setOcupado(false);
    if (j.sinRed) {
      const enCelular = await guardarParaDespues("solicitud de combustible", cuerpo, j.servidor);
      setAviso(textoGuardado("tu solicitud de combustible", enCelular, j.servidor));
    } else if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    else setAviso(`✓ Tu solicitud de combustible ya le llegó a la oficina (${hora12(j.hora)}).`);
    setComb(false); setFotoComb(""); setNotaComb("");
  };

  // llegó después de la hora límite: le manda a soporte por qué (solo a soporte)
  const pedirSoporte = async () => {
    setError(""); setAviso("");
    if (razonTarde.trim().length < 3) return setError("Escribe por qué llegaste tarde.");
    setOcupado(true);
    const j = await llamar({ accion: "soporte", razon: razonTarde.trim() }, token);
    setOcupado(false);
    if (j.sinRed) return setError("Sin señal. Para pedir acceso a soporte necesitas internet.");
    if (j.op) ponerOp(j.op);
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    setRazonTarde("");
    setAviso("✓ Listo, soporte ya recibió tu mensaje. En cuanto te dé acceso, aquí te sale para registrar tu entrada.");
  };

  const marcar = async () => {
    setError(""); setAviso("");
    if (!foto) return setError("Primero toma la foto del horómetro.");
    if (!horo.trim()) return setError("Escribe el número que marca el horómetro.");
    const tipo = !op.entrada ? "entrada" : "salida";
    const ahora = new Date();
    const cuerpo = { accion: "marcar", horometro: horo, foto, tipo, cuando: ahora.toISOString() };
    setOcupado(true);
    // si ya hay cosas esperando señal, esta va detrás de ellas (en orden)
    const j = await mandarOGuardar(tipo, cuerpo);
    setOcupado(false);
    if (j.tarde) { if (j.op) setOp(j.op); return; } // sale el recuadro para pedir acceso a soporte
    if (j.sinRed) {
      if (tipo === "entrada" && op.horario && op.horaLimite && horaDe(ahora) >= op.horaLimite)
        return setError(`Ya pasó la hora de entrada (${hora12(op.horaLimite)}). Busca señal para pedir acceso a soporte.`);
      const n = Number(String(horo).replace(/,/g, ""));
      if (tipo === "salida" && op.horoEntrada && !(n >= Number(op.horoEntrada))) return setError(`El número (${horo}) es menor que el de tu entrada (${op.horoEntrada}). Revisa el horómetro.`);
      const enCelular = await guardarParaDespues(tipo, cuerpo, j.servidor);
      const h = horaDe(ahora);
      setOp((o) => ({ ...o, [tipo]: h, [tipo === "entrada" ? "horoEntrada" : "horoSalida"]: horo }));
      setFoto(""); setHoro(""); setFrase(tipo === "entrada" ? fraseDelDia(fechaHoy()) : "");
      setAviso(textoGuardado(`tu ${tipo} de las ${hora12(h)}`, enCelular, j.servidor) + (tipo === "salida" ? " Ahora contesta las preguntas de tu reporte." : ""));
      if (tipo === "salida") { setPaso(1); setHayIncidencia(null); setComida("normal"); setFirmaOp(""); setFirmaSup(""); }
      return;
    }
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    ponerOp(j.op); setFoto(""); setHoro(""); setFrase(j.tipo === "entrada" ? fraseDelDia(fechaHoy()) : "");
    setAviso(`✓ ${j.tipo === "entrada" ? "Entrada" : "Salida"} marcada a las ${hora12(j.hora)}${j.tipo === "salida" ? " — ahora contesta las preguntas de tu reporte." : ""}`);
    if (j.tipo === "salida") { setPaso(1); setHayIncidencia(null); setComida("normal"); setFirmaOp(""); setFirmaSup(""); }
  };

  const mandarReporte = async () => {
    setError(""); setAviso("");
    if (comida === "otra" && !(comidaInicio && comidaFin && comidaFin > comidaInicio)) return setError("Revisa la hora de tu comida.");
    if (trabajos.trim().length < 3) return setError("Escribe qué hiciste hoy en la obra.");
    const horas = comida === "normal" ? ["13:00", "14:00"] : comida === "otra" ? [comidaInicio, comidaFin] : ["", ""];
    if (!firmaOp) return setError("Falta tu firma.");
    if (supervisor.trim().length < 3) return setError("Escribe el nombre de tu supervisor.");
    if (!firmaSup) return setError("Falta la firma de tu supervisor.");
    const cuerpo = { accion: "reporte", comidaInicio: horas[0], comidaFin: horas[1], incidencia: hayIncidencia ? incidencia : "", trabajos,
      firmaOperador: firmaOp, firmaSupervisor: firmaSup, supervisor: supervisor.trim() };
    setOcupado(true);
    const j = await mandarOGuardar("reporte", cuerpo);
    setOcupado(false);
    if (j.sinRed) {
      const enCelular = await guardarParaDespues("reporte", cuerpo, j.servidor);
      setOp((o) => ({ ...o, reporte: { folio: "", horasTrabajadas: "", pendiente: true } }));
      setAviso(textoGuardado("tu reporte", enCelular, j.servidor) + " Al mandarse te sale tu folio y tu PDF.");
      return;
    }
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    ponerOp(j.op);
    setPdf({ base64: j.pdf, nombre: j.nombrePdf });
    setAviso(`✓ Reporte ${j.op?.reporte?.folio || ""} enviado a la oficina`);
  };

  const PASOS = 5;
  const cajaFirma = (firma, abrir, texto = "Tu firma") => (
    <div style={{ border: "2px solid #111", background: "#fafafa", padding: 10, textAlign: "center" }}>
      {firma ? <img src={firma} alt={texto} style={{ maxWidth: "100%", maxHeight: 110 }} /> : <div style={{ color: "#aaa", padding: "24px 0", fontSize: 14 }}>Sin firma</div>}
      <button type="button" onClick={abrir} style={{ ...botonGrande(firma ? "#555" : "#1d4f91"), marginTop: 8, width: "100%" }}>{firma ? "Firmar otra vez" : "✍️ Firmar"}</button>
    </div>
  );
  const pregunta = { margin: "4px 0 0", fontSize: 18, fontWeight: 800, lineHeight: 1.3 };
  const atras = { background: "none", border: "none", color: "#666", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13.5, padding: 0, alignSelf: "flex-start" };
  const tarjeta = { background: "#fff", border: "3px solid #111", boxShadow: "8px 8px 0 #111", padding: "24px 20px", width: "100%", maxWidth: 420, boxSizing: "border-box" };
  const mensajes = (
    <>
      {actualizar && (
        <div style={{ background: "#e8f1ff", border: "2px solid #111", padding: "10px 12px", margin: "0 0 12px", fontSize: 13.5 }}>
          <b>Hay una versión nueva de la app.</b>
          <button type="button" onClick={() => window.location.reload()} style={{ display: "block", marginTop: 8, background: "#111", color: "#fff", border: "none", padding: "8px 12px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>↻ Actualizar</button>
        </div>
      )}
      {token && (pendientes > 0 || sinSenal) && (
        <div style={{ background: "#fff6d8", border: "2px solid #111", padding: "10px 12px", margin: "0 0 12px", fontSize: 13.5 }}>
          <b>📴 {sinSenal ? "Sin señal" : "Hay señal"}.</b>{" "}
          {pendientes > 0
            ? <>Tienes <b>{pendientes}</b> {pendientes === 1 ? "cosa guardada" : "cosas guardadas"} en el celular. Se {pendientes === 1 ? "envía sola" : "envían solas"} cuando haya señal; <b>no borres la app ni cierres sesión</b>.{enMemoria.some((p) => mismo(p.token, token)) && <> Tu celular ya no tiene espacio: <b>no cierres la app</b> hasta que se envíe.</>}</>
            : <>Puedes marcar y hacer tu reporte: se guarda en el celular y se envía solo.</>}
          {pendientes > 0 && <button type="button" onClick={enviarPendientes} style={{ display: "block", marginTop: 8, background: "#111", color: "#fff", border: "none", padding: "8px 12px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>↻ Enviar ahora</button>}
        </div>
      )}
      {error && <p style={{ color: "#c62828", fontSize: 14, margin: "0 0 12px", fontWeight: 600, whiteSpace: "pre-line" }}>{error}</p>}
      {aviso && <p style={{ color: "#1f8b4c", fontSize: 15, margin: "0 0 12px", fontWeight: 700 }}>{aviso}</p>}
      {frase && <div style={{ background: "#fff", border: "2px solid #111", borderLeft: "6px solid #f9b800", padding: "10px 12px", margin: "0 0 12px", fontSize: 14.5, fontWeight: 600 }}>💪 {frase}</div>}
    </>
  );

  // ---- paso del día ----
  let contenido;
  if (!token || !op) {
    contenido = !token ? (
      <form onSubmit={entrar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ margin: 0, color: "#666", fontSize: "clamp(12.5px, 3.7vw, 14.5px)", whiteSpace: "nowrap", textAlign: "center" }}>Entra con tu <b>usuario</b> y tu <b>NIP</b> del QR.</p>
        <div>
          <label style={etiqueta}>USUARIO</label>
          <input style={campo} value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="ej. juan" autoCapitalize="none" autoCorrect="off" autoComplete="username" required />
        </div>
        <div>
          <label style={etiqueta}>NIP (4 NÚMEROS)</label>
          <input style={{ ...campo, letterSpacing: 8, fontSize: 20 }} value={nip} onChange={(e) => setNip(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" type="password" placeholder="••••" autoComplete="current-password" required />
        </div>
        {mensajes}
        <button type="submit" disabled={ocupado} style={{ ...botonGrande(), opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Revisando…" : "Entrar"}</button>
        <DescargarApp paraOperador />
      </form>
    ) : (
      <div style={{ textAlign: "center" }}>
        <p style={{ color: error ? "#c62828" : "#888", fontWeight: error ? 600 : 400 }}>{error || "Cargando tu día…"}</p>
        {error && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button type="button" style={botonGrande()} onClick={() => window.location.reload()}>↻ Reintentar</button>
            <button type="button" onClick={() => salir()} style={{ background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>Salir (entrar con otro usuario)</button>
          </div>
        )}
      </div>
    );
  } else {
    const tipo = !op.entrada ? "entrada" : !op.salida ? "salida" : null;
    contenido = (
      <div>
        <h2 style={{ margin: "0 0 2px", fontSize: 20, display: "flex", alignItems: "center", gap: 8 }}>Hola, {String(op.nombre || "").split(" ")[0]} <IconoCasco size={28} /></h2>
        <p style={{ margin: "0 0 14px", color: "#888", fontSize: 13 }}>{op.fecha}</p>
        <div style={{ border: "2px solid #111", padding: "10px 12px", marginBottom: 16, fontSize: 14, background: "#fafafa" }}>
          <div><b>Máquina:</b> {op.equipo || "Sin máquina asignada"}</div>
          {op.obra && <div><b>Obra:</b> {op.obra}</div>}
          <div style={{ marginTop: 6, display: "flex", gap: 14, flexWrap: "wrap" }}>
            <span>🟢 Entrada: <b>{op.entrada ? hora12(op.entrada) : "—"}</b></span>
            <span>🔴 Salida: <b>{op.salida ? hora12(op.salida) : "—"}</b></span>
          </div>
        </div>
        {mensajes}

        {op.confirmado ? (
          <p style={{ fontWeight: 700, color: "#1f8b4c" }}>Tu día de hoy ya lo confirmó la oficina ✓</p>
        ) : !op.tieneMaquina ? (
          <p style={{ fontWeight: 600, color: "#c62828" }}>No tienes máquina asignada. Pide a la oficina que te la asigne.</p>
        ) : tipo === "entrada" && op.permiso ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, border: "2px solid #111", background: "#fff6d8", padding: 14 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>⏰ Ya pasó la hora de entrada ({hora12(op.horaLimite || "08:15")})</h3>
            {op.permiso === "pendiente" ? (
              <>
                <p style={{ margin: 0, fontSize: 14 }}>Ya le avisaste a <b>soporte</b>. En cuanto te dé acceso, aquí te sale para registrar tu entrada.</p>
                <button type="button" onClick={() => llamar({ accion: "estado" }, token).then((j) => { if (j.ok) { setOp(j.op); if (!j.op.permiso) setAviso("✓ Soporte te dio acceso. Ya puedes registrar tu entrada."); } })} style={botonGrande("#555")}>↻ Revisar si ya me dieron acceso</button>
              </>
            ) : op.permiso === "negado" ? (
              <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#c62828" }}>Soporte no autorizó registrar tu entrada de hoy. Comunícate con la oficina.</p>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: 14 }}>Para registrar tu entrada necesitas que <b>soporte</b> te dé acceso. Escribe por qué llegaste tarde:</p>
                <textarea value={razonTarde} onChange={(e) => setRazonTarde(e.target.value)} maxLength={300} rows={3} placeholder="ej. se ponchó la llanta del camión" style={{ ...campo, resize: "vertical", fontFamily: "inherit" }} />
                <button type="button" disabled={ocupado} onClick={pedirSoporte} style={{ ...botonGrande("#1d4f91"), opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Enviando…" : "📞 Contactar a soporte"}</button>
              </>
            )}
          </div>
        ) : tipo ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Marcar {tipo === "entrada" ? "ENTRADA" : "SALIDA"}</h3>
            {tipo === "salida" && <p style={{ margin: "-6px 0 0", color: "#666", fontSize: 13 }}>Al marcar tu salida te salen las preguntas para tu reporte del día.</p>}
            <input ref={entradaFoto} type="file" accept="image/*" capture="environment" onChange={elegirFoto} style={{ display: "none" }} />
            {foto ? (
              <div>
                <img src={foto} alt="Foto del horómetro" style={{ width: "100%", maxHeight: 260, objectFit: "contain", border: "2px solid #111", background: "#000" }} />
                <button type="button" onClick={() => entradaFoto.current?.click()} style={{ background: "none", border: "none", color: "#555", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: "6px 0 0" }}>Tomar otra foto</button>
              </div>
            ) : (
              <button type="button" onClick={() => entradaFoto.current?.click()} style={botonGrande("#1d4f91")}>📷 Tomar foto del horómetro</button>
            )}
            <div>
              <label style={etiqueta}>NÚMERO DEL HORÓMETRO</label>
              <input style={campo} value={horo} onChange={(e) => setHoro(e.target.value)} inputMode="decimal" placeholder={op.horoEntrada ? `mayor a ${op.horoEntrada}` : "ej. 5764.5"} />
            </div>
            <button type="button" disabled={ocupado} onClick={marcar} style={{ ...botonGrande(tipo === "entrada" ? "#1f8b4c" : ROJO), opacity: ocupado ? 0.7 : 1 }}>
              {ocupado ? "Enviando…" : tipo === "entrada" ? "✓ Marcar mi entrada" : "✓ Marcar mi salida"}
            </button>
          </div>
        ) : op.reporte ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {op.reporte.pendiente
              ? <p style={{ margin: 0, fontWeight: 700 }}>📴 Tu reporte de hoy está guardado en el celular. Se envía solo cuando haya señal.</p>
              : <p style={{ margin: 0, fontWeight: 700 }}>Tu reporte de hoy es el <b>{op.reporte.folio}</b> ✓ ({op.reporte.horasTrabajadas || 0} h trabajadas)</p>}
            {pdf && <button type="button" onClick={() => descargarPdf(pdf.base64, pdf.nombre)} style={botonGrande("#1d4f91")}>📄 Descargar mi reporte (PDF)</button>}
            <div style={{ background: "#fff", border: "2px solid #111", borderLeft: "6px solid #1f8b4c", padding: "10px 12px", fontSize: 14.5, fontWeight: 600 }}>{cierreDelDia(fechaHoy(), String(op.nombre || "").split(" ")[0])}</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Tu reporte de hoy</h3>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: "#888" }}>Paso {paso} de {PASOS}</span>
            </div>
            <div style={{ height: 6, background: "#eee" }}><div style={{ width: (paso / PASOS) * 100 + "%", height: "100%", background: ROJO, transition: "width .25s" }} /></div>

            {paso === 1 && (
              <>
                <p style={pregunta}>🍽 ¿Tu comida fue de 1:00 a 2:00?</p>
                {comida !== "otra" ? (
                  <>
                    <button type="button" style={botonGrande("#1f8b4c")} onClick={() => { setComida("normal"); setPaso(2); }}>Sí, de 1 a 2</button>
                    <button type="button" style={botonGrande("#555")} onClick={() => setComida("otra")}>Otra hora</button>
                    <button type="button" style={botonGrande("#555")} onClick={() => { setComida("no"); setPaso(2); }}>No comí</button>
                  </>
                ) : (
                  <>
                    <label style={etiqueta}>¿DE QUÉ HORA A QUÉ HORA?</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input type="time" style={campo} value={comidaInicio} onChange={(e) => setComidaInicio(e.target.value)} />
                      <span>a</span>
                      <input type="time" style={campo} value={comidaFin} onChange={(e) => setComidaFin(e.target.value)} />
                    </div>
                    <button type="button" style={botonGrande()} onClick={() => {
                      if (!(comidaInicio && comidaFin && comidaFin > comidaInicio)) return setError("Revisa la hora de tu comida: la de fin debe ser después de la de inicio.");
                      setError(""); setPaso(2);
                    }}>Siguiente →</button>
                    <button type="button" style={atras} onClick={() => setComida("normal")}>← Cambiar respuesta</button>
                  </>
                )}
              </>
            )}

            {paso === 2 && (
              <>
                <p style={pregunta}>⚠️ ¿Hubo alguna incidencia en el día?</p>
                {hayIncidencia !== true ? (
                  <>
                    <button type="button" style={botonGrande("#1f8b4c")} onClick={() => { setHayIncidencia(false); setIncidencia(""); setPaso(3); }}>No, ninguna</button>
                    <button type="button" style={botonGrande("#555")} onClick={() => setHayIncidencia(true)}>Sí, hubo</button>
                  </>
                ) : (
                  <>
                    <label style={etiqueta}>¿QUÉ PASÓ?</label>
                    <textarea style={{ ...campo, minHeight: 80, resize: "vertical" }} value={incidencia} onChange={(e) => setIncidencia(e.target.value)} placeholder="Ej. Se ponchó una llanta a las 11" autoFocus />
                    <button type="button" style={botonGrande()} onClick={() => {
                      if (incidencia.trim().length < 3) return setError("Escribe qué pasó.");
                      setError(""); setPaso(3);
                    }}>Siguiente →</button>
                  </>
                )}
                <button type="button" style={atras} onClick={() => { setError(""); if (hayIncidencia) setHayIncidencia(null); else setPaso(1); }}>← Atrás</button>
              </>
            )}

            {paso === 3 && (
              <>
                <p style={pregunta}>🛠 ¿Qué hiciste hoy en la obra?</p>
                <textarea style={{ ...campo, minHeight: 100, resize: "vertical" }} value={trabajos} onChange={(e) => setTrabajos(e.target.value)} placeholder="Ej. Excavación de zanja en el área norte" autoFocus />
                <button type="button" style={botonGrande()} onClick={() => {
                  if (trabajos.trim().length < 3) return setError("Escribe qué hiciste hoy en la obra.");
                  setError(""); setPaso(4);
                }}>Siguiente →</button>
                <button type="button" style={atras} onClick={() => { setError(""); setPaso(2); }}>← Atrás</button>
              </>
            )}

            {paso === 4 && (
              <>
                <p style={pregunta}>✍️ Tu firma</p>
                <p style={{ margin: 0, color: "#666", fontSize: 13.5 }}>Firma con tu dedo. Va en tu reporte como <b>{op.nombre}</b>.</p>
                {cajaFirma(firmaOp, () => setFirmando("op"))}
                <button type="button" style={botonGrande()} onClick={() => {
                  if (!firmaOp) return setError("Falta tu firma.");
                  setError(""); if (!supervisor) setSupervisor(op.supervisor || ""); setPaso(5);
                }}>Siguiente →</button>
                <button type="button" style={atras} onClick={() => { setError(""); setPaso(3); }}>← Atrás</button>
              </>
            )}

            {paso === 5 && (
              <>
                <p style={pregunta}>👷‍♂️ Tu supervisor de obra</p>
                <div>
                  <label style={etiqueta}>NOMBRE DE TU SUPERVISOR</label>
                  <input style={campo} value={supervisor} onChange={(e) => setSupervisor(e.target.value)} maxLength={120} placeholder="Nombre completo de quien te supervisa" />
                </div>
                <p style={{ margin: 0, color: "#666", fontSize: 13.5 }}>Pásale tu celular para que firme:</p>
                {cajaFirma(firmaSup, () => setFirmando("sup"), "Firma del supervisor")}
                <div style={{ border: "2px dashed #ccc", padding: "8px 10px", fontSize: 13, color: "#555" }}>
                  <div>🍽 Comida: <b>{comida === "normal" ? "de 1:00 a 2:00" : comida === "no" ? "no comí" : `de ${hora12(comidaInicio)} a ${hora12(comidaFin)}`}</b></div>
                  <div>⚠️ Incidencia: <b>{hayIncidencia && incidencia.trim() ? incidencia.trim() : "ninguna"}</b></div>
                  <div>🛠 Trabajos: <b>{trabajos.trim()}</b></div>
                </div>
                <button type="button" disabled={ocupado} onClick={mandarReporte} style={{ ...botonGrande(), opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Enviando…" : "✓ Enviar mi reporte"}</button>
                <button type="button" style={atras} onClick={() => { setError(""); setPaso(4); }}>← Atrás</button>
              </>
            )}
            {firmando && (
              <FirmaPad
                titulo={firmando === "op" ? "Tu firma" : "Firma del supervisor"}
                subtitulo={firmando === "op" ? op.nombre : supervisor.trim() || "Supervisor de obra"}
                onCancelar={() => setFirmando(null)}
                onGuardar={async (png) => { const chica = await achicarFirma(png); (firmando === "op" ? setFirmaOp : setFirmaSup)(chica); setFirmando(null); setError(""); }}
              />
            )}
          </div>
        )}

        {op.tieneMaquina && (
          <div style={{ marginTop: 22, borderTop: "2px dashed #ccc", paddingTop: 16 }}>
            {!comb ? (
              <button type="button" onClick={() => { setComb(true); setError(""); setAviso(""); }} style={botonGrande("#b36b00")}>⛽ Solicitar combustible</button>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 17 }}>⛽ Solicitar combustible</h3>
                <p style={{ margin: 0, color: "#555", fontSize: 14 }}>Toma una foto del <b>tablero completo</b> donde se vea el <b>nivel de combustible</b>.</p>
                <input ref={entradaComb} type="file" accept="image/*" capture="environment" onChange={elegirFotoComb} style={{ display: "none" }} />
                {fotoComb ? (
                  <div>
                    <img src={fotoComb} alt="Foto del tablero" style={{ width: "100%", maxHeight: 260, objectFit: "contain", border: "2px solid #111", background: "#000" }} />
                    <button type="button" onClick={() => entradaComb.current?.click()} style={{ background: "none", border: "none", color: "#555", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", padding: "6px 0 0" }}>Tomar otra foto</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => entradaComb.current?.click()} style={botonGrande("#1d4f91")}>📷 Tomar foto del tablero</button>
                )}
                <div>
                  <label style={etiqueta}>COMENTARIO (OPCIONAL)</label>
                  <input style={campo} value={notaComb} maxLength={200} onChange={(e) => setNotaComb(e.target.value)} placeholder="ej. queda 1/4, se acaba hoy" />
                </div>
                <button type="button" disabled={ocupado} onClick={pedirCombustible} style={{ ...botonGrande("#b36b00"), opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Enviando…" : "✓ Enviar solicitud"}</button>
                <button type="button" onClick={() => { setComb(false); setFotoComb(""); setNotaComb(""); }} style={{ background: "none", border: "none", color: "#555", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 14 }}>Cancelar</button>
              </div>
            )}
          </div>
        )}

        <button type="button" onClick={() => salir()} style={{ marginTop: 20, background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13, padding: 0 }}>
          Salir (entrar con otro usuario)
        </button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#f4f4f4", fontFamily: "'Montserrat', sans-serif", padding: "24px 14px", boxSizing: "border-box" }}>
      <div style={tarjeta}>
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <img src={logo} alt="MAQSOL" style={{ width: 70 }} />
          <div style={{ fontWeight: 800, letterSpacing: 2, fontSize: 13 }}>MAQSISTEM · OPERADORES</div>
        </div>
        {contenido}
        {!token && (
          <button type="button" className="btn-oficina" onClick={() => navigate("/login")}>
            <span className="btn-oficina-ico" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" /><path d="M3 13h18" /></svg>
            </span>
            <span className="btn-oficina-txt">
              <b>Soy de oficina</b>
              <small>Entrar con correo</small>
            </span>
            <svg className="btn-oficina-flecha" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        )}
      </div>
    </div>
  );
}

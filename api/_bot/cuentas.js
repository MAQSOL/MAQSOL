/* global process */
// Cuentas de la oficina (Supabase Auth): bloqueo tras 5 contraseñas incorrectas y reactivación desde el bot.
// El conteo de intentos se guarda en app_metadata de cada usuario (solo el servidor lo puede escribir).
// Bloquear = "ban" de Supabase: ni la página ni nadie puede entrar con esa cuenta hasta que el
// administrador del bot toque "Reactivar".

import { randomInt } from "node:crypto";

export const MAX_INTENTOS = 5;
const URL_SB = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const LLAVE = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = () => process.env.VITE_SUPABASE_ANON_KEY;
// llave nueva (sb_secret_…): solo en apikey. La vieja (eyJ…): también en Authorization.
const cabeceras = (llave) => ({ apikey: llave, ...(/^eyJ/.test(llave || "") ? { Authorization: `Bearer ${llave}` } : {}), "Content-Type": "application/json" });

async function admin(ruta, opciones = {}) {
  const r = await fetch(`${URL_SB()}/auth/v1/admin/${ruta}`, { ...opciones, headers: cabeceras(LLAVE()) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Auth admin ${r.status}: ${j.msg || j.message || j.error || ""}`);
  return j;
}

/** Usuario de Supabase por correo (o null). Son pocas cuentas: se leen todas. */
export async function usuarioPorCorreo(correo) {
  const c = String(correo || "").trim().toLowerCase();
  for (let pagina = 1; pagina <= 5; pagina++) {
    const j = await admin(`users?page=${pagina}&per_page=200`);
    const lista = j.users || [];
    const u = lista.find((x) => String(x.email || "").toLowerCase() === c);
    if (u) return u;
    if (lista.length < 200) break;
  }
  return null;
}

export const usuarioPorId = (id) => admin(`users/${encodeURIComponent(id)}`);
const actualizar = (id, cambios) => admin(`users/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(cambios) });

export const estaBloqueado = (u) => !!u?.app_metadata?.bloqueado || (u?.banned_until && new Date(u.banned_until) > new Date());
export const nombreDe = (u) => u?.user_metadata?.nombre || u?.user_metadata?.full_name || u?.email || "la cuenta";

/** Intenta entrar con Supabase (llave pública). → { ok, sesion } | { ok:false, codigo } */
export async function probarContrasena(correo, password) {
  const r = await fetch(`${URL_SB()}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: cabeceras(ANON()), body: JSON.stringify({ email: correo, password })
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.access_token) return { ok: true, sesion: { access_token: j.access_token, refresh_token: j.refresh_token } };
  const codigo = String(j.error_code || j.code || j.error || "");
  return { ok: false, codigo, baneado: /banned/i.test(codigo + " " + (j.msg || j.error_description || "")), status: r.status };
}

export const reiniciarIntentos = (u) => actualizar(u.id, { app_metadata: { fallos_login: 0, bloqueado: false } });

/** Suma un intento fallido; al quinto bloquea la cuenta. → { fallos, bloqueado } */
export async function sumarFallo(u) {
  const fallos = (Number(u.app_metadata?.fallos_login) || 0) + 1;
  if (fallos >= MAX_INTENTOS) {
    await actualizar(u.id, { ban_duration: "876000h", app_metadata: { fallos_login: fallos, bloqueado: true, bloqueado_en: new Date().toISOString() } });
    return { fallos, bloqueado: true };
  }
  await actualizar(u.id, { app_metadata: { fallos_login: fallos } });
  return { fallos, bloqueado: false };
}

// contraseña temporal fácil de dictar: sin 0/O ni 1/l/I
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
export const contrasenaTemporal = () => Array.from({ length: 10 }, () => LETRAS[randomInt(LETRAS.length)]).join("");

/** Reactiva la cuenta; con nueva=true le pone una contraseña temporal y la devuelve. */
export async function reactivar(id, nueva) {
  const password = nueva ? contrasenaTemporal() : null;
  await actualizar(id, { ban_duration: "none", ...(password ? { password } : {}), app_metadata: { fallos_login: 0, bloqueado: false, reactivada_en: new Date().toISOString() } });
  return password;
}

/** Aviso en privado al administrador del bot con los botones para reactivar. */
export async function avisarBloqueo(u, { tg, db }) {
  const a = await db.config("admin");
  if (!a?.chatId) return false;
  await tg.botones(a.chatId,
    `🔒 *Cuenta bloqueada*\n${nombreDe(u)} (${u.email}) se equivocó de contraseña ${MAX_INTENTOS} veces y su cuenta quedó bloqueada.\n\n¿La reactivo?`,
    [{ id: `cta:misma:${u.id}`, title: "✓ Reactivar (misma contraseña)" }, { id: `cta:nueva:${u.id}`, title: "🔑 Reactivar con contraseña nueva" }]);
  return true;
}

/** El administrador tocó un botón de "Cuenta bloqueada". */
export async function atenderCuenta(data, chatId, d) {
  const [, accion, id] = String(data).split(":");
  const a = await d.db.config("admin");
  if (!a?.chatId || String(chatId) !== String(a.chatId)) return d.tg.texto(chatId, "Solo el administrador del bot puede reactivar cuentas.");
  let u;
  try { u = await usuarioPorId(id); } catch { return d.tg.texto(chatId, "No encontré esa cuenta."); }
  if (!estaBloqueado(u)) return d.tg.texto(chatId, `La cuenta de ${nombreDe(u)} ya está activa.`);
  const password = await reactivar(id, accion === "nueva");
  if (!password) return d.tg.texto(chatId, `✓ Listo, reactivé la cuenta de *${nombreDe(u)}*. Ya puede entrar con su *misma contraseña*.`);
  return d.tg.texto(chatId, `✓ Listo, reactivé la cuenta de *${nombreDe(u)}* con una contraseña nueva:\n\n\`${password}\`\n\nMándasela por privado. Entra con su correo (${u.email}) y esa contraseña; después la puede cambiar con "¿Olvidaste tu contraseña?".`);
}

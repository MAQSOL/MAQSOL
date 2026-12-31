/* global process */
// Inicio de sesión de la oficina con bloqueo: tras 5 contraseñas incorrectas la cuenta se bloquea
// y al administrador del bot le llega un aviso en privado para reactivarla.
//   POST { correo, password } → 200 { ok, sesion: { access_token, refresh_token } }
//                             → 401 { error, quedan }   contraseña incorrecta
//                             → 423 { error, bloqueado: true }
import { tg } from "./_bot/telegram.js";
import { crearDb } from "./_bot/conexiones.js";
import { MAX_INTENTOS, usuarioPorCorreo, estaBloqueado, probarContrasena, reiniciarIntentos, sumarFallo, avisarBloqueo } from "./_bot/cuentas.js";

const BLOQUEADA = "Tu cuenta está bloqueada por intentos fallidos. Pide al administrador que la reactive.";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  const correo = String(req.body?.correo || "").trim().toLowerCase().slice(0, 200);
  const password = String(req.body?.password || "").slice(0, 200);
  if (!correo || !password) return res.status(400).json({ error: "Escribe tu correo y tu contraseña." });
  // sin la llave del servidor no se puede llevar la cuenta de intentos: la página entra como antes
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: "sin_configurar" });

  try {
    const u = await usuarioPorCorreo(correo);
    if (u && estaBloqueado(u)) return res.status(423).json({ error: BLOQUEADA, bloqueado: true });

    const r = await probarContrasena(correo, password);
    if (r.ok) {
      if (u && Number(u.app_metadata?.fallos_login) > 0) { try { await reiniciarIntentos(u); } catch (e) { console.error("Reiniciar intentos:", e?.message || e); } }
      return res.status(200).json({ ok: true, sesion: r.sesion });
    }
    if (r.baneado) return res.status(423).json({ error: BLOQUEADA, bloqueado: true });
    // correo que no existe: misma respuesta que contraseña incorrecta (no se dice qué correos hay)
    if (!u) return res.status(401).json({ error: "Correo o contraseña incorrectos" });

    const { fallos, bloqueado } = await sumarFallo(u);
    if (bloqueado) {
      try { await avisarBloqueo(u, { tg, db: crearDb() }); } catch (e) { console.error("Aviso de bloqueo:", e?.message || e); }
      return res.status(423).json({ error: BLOQUEADA, bloqueado: true });
    }
    const quedan = MAX_INTENTOS - fallos;
    return res.status(401).json({ error: `Correo o contraseña incorrectos. Te ${quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`} antes de que se bloquee la cuenta.`, quedan });
  } catch (e) {
    console.error("Login:", e?.message || e);
    return res.status(503).json({ error: "sin_configurar" });
  }
}

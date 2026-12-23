/* global process */
// La app le avisa al grupo de los jefes (Telegram) cuando se registra o se cambia un mantenimiento
// de un equipo interno. El servidor lee el equipo ya guardado (no confía en el texto de la página).
//   POST { tipo: "mantto", equipoId, mid, nuevo: true | false }
//   Authorization: Bearer <sesión de la oficina>
import { usuarioValido } from "./_bot/sesion.js";
import { tg } from "./_bot/telegram.js";
import { crearDb } from "./_bot/conexiones.js";
import { textoMantto } from "./_bot/avisosEquipos.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!(await usuarioValido(token))) return res.status(401).json({ error: "Sesión no válida. Vuelve a iniciar sesión." });
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(503).json({ error: "El bot de Telegram no está configurado." });

  const b = req.body || {};
  if (b.tipo !== "mantto") return res.status(400).json({ error: "Aviso no válido." });
  const equipoId = String(b.equipoId || "").slice(0, 80), mid = String(b.mid || "").slice(0, 80);
  if (!equipoId || !mid) return res.status(400).json({ error: "Falta el equipo o el mantenimiento." });

  const db = crearDb();
  try {
    const grupo = await db.grupoJefes();
    if (!grupo) return res.status(200).json({ enviado: false, motivo: "No hay grupo de jefes activo (/activar)." });
    const eq = await db.fila("equipos_internos", equipoId);
    const m = (eq?.mantenimientos || []).find((x) => x.mid === mid);
    if (!m) return res.status(404).json({ error: "No encontré ese mantenimiento." });
    await tg.texto(grupo, textoMantto(eq, m, b.nuevo !== false));
    return res.status(200).json({ enviado: true });
  } catch (e) {
    console.error("Aviso de mantenimiento:", e?.message || e);
    return res.status(500).json({ error: "No se pudo avisar por Telegram." });
  }
}

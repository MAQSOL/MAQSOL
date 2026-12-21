/* global process */
// Revisa con Supabase que la sesión de quien manda el correo sea real. Prueba con la llave pública y,
// si el servidor no la tiene o no sirve, con la llave del servidor (la misma que usa el bot).
export async function usuarioValido(token) {
  if (!token) return false;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const llaves = [process.env.VITE_SUPABASE_ANON_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].filter(Boolean);
  for (const llave of llaves) {
    try {
      const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: llave, Authorization: `Bearer ${token}` } });
      if (r.ok) return true;
      // 401/403 por el token del usuario: no sirve probar otra llave
      const j = await r.json().catch(() => ({}));
      if (/jwt|token|session|expired|sub claim/i.test(String(j.msg || j.error_code || j.message || ""))) return false;
    } catch {
      /* sin conexión con Supabase: se prueba la siguiente */
    }
  }
  return false;
}

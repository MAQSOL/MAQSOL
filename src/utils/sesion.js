import { supabase } from "../supabaseClient";

// Token de la sesión para llamar al servidor (ej. /api/enviar-correo). Si la pestaña llevaba rato
// abierta el token pudo vencer: si le queda menos de 2 minutos, se renueva antes de usarlo.
export async function tokenFresco() {
  const { data } = await supabase.auth.getSession();
  const s = data?.session;
  if (s && s.expires_at && s.expires_at * 1000 - Date.now() > 120000) return s.access_token;
  try {
    const { data: nuevo } = await supabase.auth.refreshSession();
    if (nuevo?.session?.access_token) return nuevo.session.access_token;
  } catch {
    /* sin renovar: se usa el que hay */
  }
  return s?.access_token || "";
}

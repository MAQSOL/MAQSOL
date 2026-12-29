import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { supabase } from "../supabaseClient";
import { fijarAutorActividad } from "../utils/actividad";

const AuthContext = createContext(null);

export const PALETA_COLORES = [
  { clave: "azul", nombre: "Azul", valor: "#1d5c8f", oscuro: "#154970" },
  { clave: "gris", nombre: "Gris", valor: "#52525b", oscuro: "#3f3f46" },
  { clave: "naranja", nombre: "Naranja", valor: "#c2660c", oscuro: "#9a5109" },
  { clave: "verde", nombre: "Verde", valor: "#1f8b4c", oscuro: "#166838" },
  { clave: "rojoclaro", nombre: "Rojo claro", valor: "#c0394f", oscuro: "#9c2d3f" }
];

function aplicarColor(clave, recordar = true) {
  const c = PALETA_COLORES.find((p) => p.clave === clave) || PALETA_COLORES[0];
  document.documentElement.style.setProperty("--acento", c.valor);
  document.documentElement.style.setProperty("--acento-oscuro", c.oscuro);
  // se recuerda en este navegador para que la pantalla de carga salga ya con el color del usuario
  if (recordar && clave) { try { localStorage.setItem("maqsol_color", clave); } catch { /* sin espacio */ } }
}

// al abrir la app: color del último usuario de este navegador (antes de que cargue su perfil)
try { const guardado = localStorage.getItem("maqsol_color"); if (guardado) aplicarColor(guardado, false); } catch { /* sin acceso */ }

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [cargando, setCargando] = useState(true);

  const cargarPerfil = useCallback(async (sesion) => {
    if (!sesion) {
      setProfile(null);
      setCargando(false);
      aplicarColor(null);
      return;
    }
    const { data } = await supabase
      .from("perfiles")
      .select("*")
      .eq("id", sesion.user.id)
      .maybeSingle();
    const p = data || { id: sesion.user.id, rol: "vendedor" };
    // modo desarrollador (NIP): vale hasta modo_dev_hasta; se calcula aquí, no en cada pintada
    p.modoDevActivo = !!p.modo_dev_hasta && new Date(p.modo_dev_hasta) > new Date();
    fijarAutorActividad({ uid: sesion.user.id, nombre: p.nombre_completo || p.apodo || (sesion.user.email || "").split("@")[0] });
    // el correo se copia al perfil para que el chat lo muestre a los demás
    if (data && data.correo !== sesion.user.email) {
      supabase.from("perfiles").update({ correo: sesion.user.email }).eq("id", sesion.user.id).then(() => {}, () => {});
    }
    setProfile(p);
    aplicarColor(p.color_acento);
    setCargando(false);
  }, []);

  useEffect(() => {
    let activo = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return;
      setSession(data.session);
      cargarPerfil(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, sesion) => {
        if (!activo) return;
        setSession(sesion);
        setCargando(true);
        cargarPerfil(sesion);
      }
    );

    return () => {
      activo = false;
      listener.subscription.unsubscribe();
    };
  }, [cargarPerfil]);

  async function actualizarPerfil(cambios) {
    if (!session) return false;
    const { error } = await supabase
      .from("perfiles")
      .update(cambios)
      .eq("id", session.user.id);
    if (error) {
      alert("No se pudo guardar: " + error.message);
      return false;
    }
    setProfile((p) => {
      const nuevo = { ...p, ...cambios };
      if (cambios.color_acento !== undefined) aplicarColor(nuevo.color_acento);
      return nuevo;
    });
    return true;
  }

  const esAdminReal = profile?.rol === "admin";
  const modoDev = !esAdminReal && !!profile?.modoDevActivo;
  // en modo desarrollador se trabaja con los mismos permisos que un admin (también en Supabase: es_admin())
  const isAdmin = esAdminReal || modoDev;

  async function activarModoDev(nip) {
    const { data, error } = await supabase.rpc("activar_modo_desarrollador", { p_nip: nip });
    if (error) return { ok: false, error: "No se pudo activar: " + error.message };
    if (data?.ok) await cargarPerfil(session);
    return data || { ok: false, error: "Sin respuesta" };
  }
  async function desactivarModoDev() {
    await supabase.rpc("desactivar_modo_desarrollador");
    await cargarPerfil(session);
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        profile,
        isAdmin,
        esAdminReal,
        modoDev,
        activarModoDev,
        desactivarModoDev,
        cargando,
        actualizarPerfil
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

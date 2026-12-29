import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth, PALETA_COLORES } from "../contexts/AuthContext";
import OtpInput from "./OtpInput";
import { TEMAS, temaActual, guardarTema } from "../utils/tema";
import { ControlesFondo } from "./FondoInicio";
import { useFondoInicio } from "../hooks/useFondoInicio";
import { ESTILOS_CARGA, estiloCarga, guardarEstiloCarga } from "../utils/pantallaCarga";
import { AnimacionCarga } from "./CargandoMaq";

function nombreDeUsuario(profile, user) {
  if (profile?.apodo) return profile.apodo;
  if (profile?.nombre_completo) return profile.nombre_completo;
  const local = (user?.email || "").split("@")[0] || "";
  if (!local) return "";
  return local
    .split(/[._-]/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function comprimirImagen(file, maxAncho = 240) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width,
          h = img.height;
        if (w > maxAncho) {
          h = Math.round(h * (maxAncho / w));
          w = maxAncho;
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

const estiloDropdown = {
  position: "absolute",
  right: 0,
  top: "calc(100% + 8px)",
  background: "#fff",
  border: "1px solid #eee",
  borderRadius: "12px",
  boxShadow: "0 8px 24px rgba(0,0,0,.12)",
  padding: "14px",
  width: "300px",
  maxWidth: "calc(100vw - 24px)",
  boxSizing: "border-box",
  zIndex: 50
};

const estiloItem = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  gap: "12px",
  textAlign: "left",
  background: "transparent",
  border: "none",
  borderRadius: "8px",
  padding: "10px 8px",
  cursor: "pointer",
  fontSize: "14px",
  fontWeight: "600",
  color: "#333"
};

// íconos de línea del menú (mismo grosor y tamaño, color gris; heredan el color del renglón)
function IconoMenu({ tipo }) {
  const trazos = {
    foto: (<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>),
    apodo: (<><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></>),
    tablero: (<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
    carga: (<><path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7v5l3 2" /></>),
    fondo: (<><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></>),
    tema: (<><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none" /></>),
    config: (<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
    salir: (<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>),
  };
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "0 0 auto", opacity: 0.75 }}>
      {trazos[tipo]}
    </svg>
  );
}

// flechita de las filas que abren otra pantalla
function FlechaFila() {
  return (
    <svg className="config-flecha" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
  );
}

// dibujito de cada tema para elegirlo
function MiniaturaTema({ id }) {
  const min = id === "minimal";
  const caja = { width: "100%", height: 70, flex: "0 0 auto", display: "flex", gap: 5, padding: 7, boxSizing: "border-box", background: min ? "#f6f6f4" : "#fff", border: min ? "1px solid #e6e6e2" : "2px solid #111", borderRadius: min ? 8 : 0 };
  const barra = { width: 18, background: min ? "#fff" : "#fafafa", borderRight: min ? "1px solid #e6e6e2" : "2px solid #111", borderRadius: min ? 4 : 0 };
  const tarjeta = (c) => ({ flex: 1, background: "#fff", borderRadius: min ? 4 : 0, border: min ? "1px solid #e6e6e2" : "none", borderLeft: min ? "1px solid #e6e6e2" : "3px solid " + c, boxShadow: min ? "0 1px 2px rgba(0,0,0,.06)" : "none" });
  return (
    <span aria-hidden="true" style={caja}>
      <span style={barra} />
      <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
        <span style={{ height: 6, width: "70%", background: "#111", borderRadius: min ? 3 : 0, opacity: min ? 0.75 : 1 }} />
        <span style={{ flex: 1, display: "flex", gap: 3 }}><span style={tarjeta("#8F1D2C")} /><span style={tarjeta("#111")} /></span>
      </span>
    </span>
  );
}

// enMenu: va en la cabecera del menú lateral; sus paneles se dibujan sobre la página (fuera del menú)
export default function UserMenu({ enMenu = false }) {
  const { user, profile, isAdmin, esAdminReal, modoDev, activarModoDev, desactivarModoDev, actualizarPerfil } = useAuth();
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const cajaBoton = useRef(null);
  const cajaFlotante = useRef(null);
  const [pos, setPos] = useState(null); // dónde se abre el panel cuando va en el menú lateral
  const [vista, setVista] = useState(null); // null | 'foto' | 'apodo' | 'config' | 'tema' | 'fondo'
  const fondo = useFondoInicio(); // fondo de Inicio y vidrio, también se cambia desde aquí
  const enInicio = useLocation().pathname === "/";
  const [tema, setTema] = useState(temaActual);
  const [carga, setCarga] = useState(estiloCarga);
  const [apodo, setApodo] = useState("");
  const [pass1, setPass1] = useState("");
  const [pass2, setPass2] = useState("");
  const [msgPass, setMsgPass] = useState("");
  const [telefono, setTelefono] = useState(profile?.telefono || "");
  const [guardandoTelefono, setGuardandoTelefono] = useState(false);
  const [puesto, setPuesto] = useState(profile?.puesto || "");
  const [nipDev, setNipDev] = useState("");
  const [estadoNip, setEstadoNip] = useState("idle"); // idle | success | error
  const [msgDev, setMsgDev] = useState("");
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const fileRef = useRef(null);

  // en el menú lateral: se cierra al tocar fuera o con Escape
  useEffect(() => {
    if (!enMenu || !abierto) return;
    const fuera = (e) => {
      if (cajaBoton.current?.contains(e.target) || cajaFlotante.current?.contains(e.target)) return;
      setAbierto(false);
    };
    const esc = (e) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); };
  }, [enMenu, abierto]);

  if (!user) return null;

  const nombreMostrado = nombreDeUsuario(profile, user);

  function toggleMenu() {
    if (enMenu && cajaBoton.current) {
      const r = cajaBoton.current.getBoundingClientRect();
      setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - 312)), top: r.bottom });
    }
    setAbierto((v) => !v);
    setVista(null);
    setMsgPass("");
    setTelefono(profile?.telefono || "");
    setPuesto(profile?.puesto || "");
    setNipDev("");
    setEstadoNip("idle");
    setMsgDev("");
  }

  async function guardarPuesto() {
    await actualizarPerfil({ puesto: puesto.trim() });
  }

  async function entrarModoDev(nip) {
    const r = await activarModoDev(nip);
    if (r.ok) {
      setEstadoNip("success");
      setMsgDev("");
    } else {
      setEstadoNip("error");
      setMsgDev(r.error || "NIP incorrecto");
      setNipDev("");
    }
  }

  async function guardarTelefono() {
    setGuardandoTelefono(true);
    await actualizarPerfil({ telefono: telefono.trim() });
    setGuardandoTelefono(false);
  }

  async function onArchivo(e) {
    const file = e.target.files[0];
    if (!file) return;
    setSubiendoFoto(true);
    const base64 = await comprimirImagen(file);
    await actualizarPerfil({ foto_url: base64 });
    setSubiendoFoto(false);
  }

  function abrirApodo() {
    setApodo(profile?.apodo || "");
    setVista("apodo");
  }

  async function guardarApodo() {
    if (!apodo.trim()) return;
    const ok = await actualizarPerfil({ apodo: apodo.trim() });
    if (ok) setVista(null);
  }

  async function cambiarPassword() {
    setMsgPass("");
    if (pass1.length < 6) {
      setMsgPass("Mínimo 6 caracteres.");
      return;
    }
    if (pass1 !== pass2) {
      setMsgPass("Las contraseñas no coinciden.");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: pass1 });
    if (error) {
      setMsgPass(error.message);
      return;
    }
    setMsgPass("Contraseña actualizada ✓");
    setPass1("");
    setPass2("");
  }

  async function cerrarSesion() {
    await supabase.auth.signOut();
    navigate("/login");
  }

  const envolver = (paneles) => (enMenu && abierto && pos
    ? createPortal(<div ref={cajaFlotante} className="usermenu-flotante" style={{ left: pos.left, top: pos.top }}>{paneles}</div>, document.body)
    : paneles);

  return (
    <div ref={cajaBoton} className={enMenu ? "usermenu en-menu" : "usermenu"} style={{ position: "relative", flexShrink: 0 }}>
      <button
        onClick={toggleMenu}
        className="usermenu-boton"
        aria-haspopup="menu"
        aria-expanded={abierto}
        title="Tu perfil"
      >
        {profile?.foto_url ? (
          <img
            src={profile.foto_url}
            alt=""
            style={{
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              objectFit: "cover",
              flex: "0 0 auto"
            }}
          />
        ) : (
          <span
            style={{
              width: "28px",
              height: "28px",
              flex: "0 0 auto",
              borderRadius: "50%",
              background: "var(--acento)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: "700",
              fontSize: "13px"
            }}
          >
            {(nombreMostrado || "?").charAt(0).toUpperCase()}
          </span>
        )}
        <span className="usermenu-texto">
          <strong>{nombreMostrado}</strong>
          <small style={modoDev ? { color: "#c98a00" } : undefined}>{modoDev ? "Modo desarrollador" : isAdmin ? "Administrador" : "Usuario"}</small>
        </span>
        <svg className="usermenu-flecha" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: abierto ? "rotate(180deg)" : "none" }}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {envolver(<>
      {abierto && vista === null && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <div
            style={{
              fontSize: "12.5px",
              color: "#999",
              marginBottom: "8px",
              wordBreak: "break-all"
            }}
          >
            {user.email}
          </div>
          <button className="usermenu-item" style={estiloItem} onClick={() => setVista("foto")}>
            <IconoMenu tipo="foto" />Foto de perfil
          </button>
          <button className="usermenu-item" style={estiloItem} onClick={abrirApodo}>
            <IconoMenu tipo="apodo" />Editar apodo
          </button>
          <button className="usermenu-item" style={estiloItem} onClick={() => setVista("config")}>
            <IconoMenu tipo="config" />Configuración
          </button>
          <hr style={{ margin: "8px 0", border: "none", borderTop: "1px solid #eee" }} />
          <button
            className="usermenu-item"
            style={{ ...estiloItem, color: "#b00020" }}
            onClick={cerrarSesion}
          >
            <IconoMenu tipo="salir" />Cerrar sesión
          </button>
        </div>
      )}

      {abierto && vista === "foto" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista(null)}>
            ← Volver
          </button>
          <h4 style={{ margin: "0 0 10px" }}>Foto de perfil</h4>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: "12px" }}>
            {profile?.foto_url ? (
              <img
                src={profile.foto_url}
                alt=""
                style={{ width: "80px", height: "80px", borderRadius: "50%", objectFit: "cover" }}
              />
            ) : (
              <span
                style={{
                  width: "80px",
                  height: "80px",
                  borderRadius: "50%",
                  background: "var(--acento)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: "700",
                  fontSize: "30px"
                }}
              >
                {(nombreMostrado || "?").charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={onArchivo}
          />
          <button
            style={{
              width: "100%",
              background: "var(--acento)",
              color: "#fff",
              border: "none",
              borderRadius: 0,
              padding: "10px",
              fontWeight: "700",
              cursor: "pointer"
            }}
            disabled={subiendoFoto}
            onClick={() => fileRef.current?.click()}
          >
            {subiendoFoto ? "Subiendo…" : "Subir foto"}
          </button>
          {profile?.foto_url && (
            <button
              style={{ ...estiloItem, color: "#b00020", textAlign: "center", marginTop: "6px" }}
              onClick={() => actualizarPerfil({ foto_url: null })}
            >
              Quitar foto
            </button>
          )}
        </div>
      )}

      {abierto && vista === "apodo" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista(null)}>
            ← Volver
          </button>
          <h4 style={{ margin: "0 0 10px" }}>Editar apodo</h4>
          <input
            autoFocus
            value={apodo}
            onChange={(e) => setApodo(e.target.value)}
            placeholder="¿Cómo quieres que te saluden?"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "10px",
              borderRadius: 0,
              border: "1px solid #ddd",
              marginBottom: "10px"
            }}
          />
          <button
            style={{
              width: "100%",
              background: "var(--acento)",
              color: "#fff",
              border: "none",
              borderRadius: 0,
              padding: "10px",
              fontWeight: "700",
              cursor: "pointer"
            }}
            onClick={guardarApodo}
          >
            Guardar
          </button>
        </div>
      )}

      {abierto && vista === "tema" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista("config")}>
            ← Volver
          </button>
          <h4 style={{ margin: "0 0 12px" }}>Tema</h4>
          <div role="radiogroup" aria-label="Tema" className="temas-opciones">
            {TEMAS.map((t) => {
              const sel = tema === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  onClick={() => { guardarTema(t.id); setTema(t.id); }}
                  className={"tema-opcion" + (sel ? " sel" : "")}
                >
                  <MiniaturaTema id={t.id} />
                  <span className="tema-pie">
                    <span className="tema-punto" aria-hidden="true" />
                    <strong>{t.nombre}</strong>
                  </span>
                  <small>{t.desc}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {abierto && vista === "carga" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista("config")}>
            ← Volver
          </button>
          <h4 style={{ margin: "0 0 12px" }}>Pantalla de carga</h4>
          <div role="radiogroup" aria-label="Pantalla de carga" className="temas-opciones">
            {ESTILOS_CARGA.map((e) => {
              const sel = carga === e.id;
              return (
                <button key={e.id} type="button" role="radio" aria-checked={sel}
                  className={"tema-opcion carga-opcion" + (sel ? " sel" : "")}
                  onClick={() => { guardarEstiloCarga(e.id); setCarga(e.id); }}>
                  <span className="carga-vista"><span className={"carga-escala carga-" + e.id}><AnimacionCarga estilo={e.id} /></span></span>
                  <span className="tema-pie"><span className="tema-punto" aria-hidden="true" /><strong>{e.nombre}</strong></span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {abierto && vista === "fondo" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista("config")}>
            ← Volver
          </button>
          <div className="fondo-cuerpo"><ControlesFondo fondo={fondo} /></div>
        </div>
      )}

      {abierto && vista === "config" && (
        <div className="usermenu-panel" style={estiloDropdown}>
          <button style={{ ...estiloItem, fontWeight: 400, color: "#999", padding: "0 0 10px" }} onClick={() => setVista(null)}>
            ← Volver
          </button>
          <h4 style={{ margin: "0 0 4px" }}>Configuración</h4>

          <div style={{ fontSize: "12px", color: "#999", marginTop: "10px" }}>APARIENCIA</div>
          <div className="config-grupo">
            <button type="button" className="usermenu-item config-fila" style={estiloItem} onClick={() => setVista("tema")}>
              <IconoMenu tipo="tema" /><span>Tema</span><small>{TEMAS.find((x) => x.id === tema)?.nombre}</small><FlechaFila />
            </button>
            {/* el fondo y el vidrio solo existen en el tema Minimalista */}
            {tema === "minimal" && (
              <button type="button" className="usermenu-item config-fila" style={estiloItem} onClick={() => setVista("fondo")}>
                <IconoMenu tipo="fondo" /><span>Fondo</span><small>{fondo.activo ? "Encendido" : "Apagado"}</small><FlechaFila />
              </button>
            )}
            <button type="button" className="usermenu-item config-fila" style={estiloItem} onClick={() => setVista("carga")}>
              <IconoMenu tipo="carga" /><span>Pantalla de carga</span><small>{ESTILOS_CARGA.find((x) => x.id === carga)?.nombre}</small><FlechaFila />
            </button>
            {enInicio && (
              <button type="button" className="usermenu-item config-fila" style={estiloItem} onClick={() => { setAbierto(false); window.dispatchEvent(new Event("maqsol:editar-tablero")); }}>
                <IconoMenu tipo="tablero" /><span>Editar tablero</span><FlechaFila />
              </button>
            )}
          </div>

          <div style={{ fontSize: "12px", color: "#999", marginTop: "10px" }}>CORREO</div>
          <div style={{ fontSize: "13.5px", marginBottom: "12px", wordBreak: "break-all" }}>
            {user.email}
          </div>

          <div style={{ fontSize: "12px", color: "#999" }}>TELÉFONO (aparece en tus cotizaciones)</div>
          <div style={{ display: "flex", gap: "6px", margin: "6px 0 14px" }}>
            <input
              type="tel"
              placeholder="+52 998 000 0000"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              style={{
                flex: 1,
                padding: "9px",
                borderRadius: 0,
                border: "1px solid #ddd"
              }}
            />
            <button
              onClick={guardarTelefono}
              disabled={guardandoTelefono}
              style={{
                background: "var(--acento)",
                color: "#fff",
                border: "none",
                borderRadius: 0,
                padding: "0 14px",
                fontWeight: "700",
                cursor: guardandoTelefono ? "default" : "pointer",
                opacity: guardandoTelefono ? 0.6 : 1
              }}
            >
              Guardar
            </button>
          </div>

          <div style={{ fontSize: "12px", color: "#999" }}>PUESTO (aparece en el chat)</div>
          <div style={{ display: "flex", gap: "6px", margin: "6px 0 14px" }}>
            <input
              placeholder="Ej. Gerente de operaciones"
              value={puesto}
              onChange={(e) => setPuesto(e.target.value)}
              style={{ flex: 1, padding: "9px", borderRadius: 0, border: "1px solid #ddd" }}
            />
            <button
              onClick={guardarPuesto}
              style={{ background: "var(--acento)", color: "#fff", border: "none", borderRadius: 0, padding: "0 14px", fontWeight: "700", cursor: "pointer" }}
            >
              Guardar
            </button>
          </div>

          <div style={{ fontSize: "12px", color: "#999" }}>CAMBIAR CONTRASEÑA</div>
          <input
            type="password"
            placeholder="Nueva contraseña"
            value={pass1}
            onChange={(e) => setPass1(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "9px",
              borderRadius: 0,
              border: "1px solid #ddd",
              margin: "6px 0"
            }}
          />
          <input
            type="password"
            placeholder="Repetir contraseña"
            value={pass2}
            onChange={(e) => setPass2(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "9px",
              borderRadius: 0,
              border: "1px solid #ddd",
              marginBottom: "6px"
            }}
          />
          {msgPass && (
            <div style={{ fontSize: "12px", color: msgPass.includes("✓") ? "#1f8b4c" : "#b00020", marginBottom: "6px" }}>
              {msgPass}
            </div>
          )}
          <button
            style={{
              width: "100%",
              background: "#f5f5f5",
              color: "#333",
              border: "none",
              borderRadius: 0,
              padding: "9px",
              fontWeight: "700",
              cursor: "pointer",
              marginBottom: "14px"
            }}
            onClick={cambiarPassword}
          >
            Actualizar contraseña
          </button>

          <div style={{ fontSize: "12px", color: "#999", marginBottom: "8px" }}>COLOR DEL SISTEMA</div>
          <div style={{ display: "flex", gap: "8px" }}>
            {PALETA_COLORES.map((c) => (
              <button
                key={c.clave}
                title={c.nombre}
                onClick={() => actualizarPerfil({ color_acento: c.clave })}
                style={{
                  width: "30px",
                  height: "30px",
                  borderRadius: "50%",
                  background: c.valor,
                  border:
                    profile?.color_acento === c.clave ||
                    (!profile?.color_acento && c.clave === "azul")
                      ? "3px solid #333"
                      : "3px solid transparent",
                  cursor: "pointer"
                }}
              />
            ))}
          </div>

          <div style={{ fontSize: "12px", color: "#999", margin: "16px 0 6px" }}>MODO DESARROLLADOR</div>
          {esAdminReal ? (
            <div style={{ fontSize: "12.5px", color: "#777" }}>Eres administrador: ya tienes todos los permisos.</div>
          ) : modoDev ? (
            <div>
              <div style={{ fontSize: "12.5px", color: "#c98a00", fontWeight: 700, marginBottom: "8px" }}>
                Activo hasta las {new Date(profile.modo_dev_hasta).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })} · tienes permisos de administrador
              </div>
              <button
                onClick={desactivarModoDev}
                style={{ width: "100%", background: "#f5f5f5", color: "#333", border: "none", borderRadius: 0, padding: "9px", fontWeight: "700", cursor: "pointer" }}
              >
                Salir del modo desarrollador
              </button>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: "12.5px", color: "#777", marginBottom: "8px" }}>Escribe el NIP para trabajar con permisos de administrador por 12 horas.</div>
              <OtpInput length={6} value={nipDev} status={estadoNip} onChange={(v) => { setNipDev(v); setEstadoNip("idle"); }} onComplete={entrarModoDev} />
              {msgDev && <div style={{ fontSize: "12px", color: "#b00020", marginTop: "6px" }}>{msgDev}</div>}
            </div>
          )}
        </div>
      )}
      </>)}
    </div>
  );
}

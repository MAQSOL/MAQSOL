import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { RECORDATORIOS, VENTANA_MIN } from "../utils/recordatorios";
import logo from "../assets/logo.png";

const hoyClave = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const minutosDe = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const escribir = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin storage */ } };

const soportaNotif = () => typeof window !== "undefined" && "Notification" in window;

/** Recordatorios que tocan ahora y aún no se mostraron hoy (los marca como mostrados). */
function pendientesAhora() {
  const ahora = new Date();
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const hoy = hoyClave(ahora);
  return RECORDATORIOS.filter((r) => {
    if (!r.dias.includes(ahora.getDay())) return false;
    const ini = minutosDe(r.hora);
    if (min < ini || min > ini + VENTANA_MIN) return false;
    const clave = `rec:${r.id}:${hoy}`;
    if (leer(clave)) return false;
    escribir(clave, "1");
    return true;
  });
}

export default function Recordatorios() {
  const { session } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [avisos, setAvisos] = useState([]);
  const [pedirPermiso, setPedirPermiso] = useState(false);
  const uid = session?.user?.id;

  useEffect(() => {
    if (!uid) return;
    if (soportaNotif() && Notification.permission === "default" && leer("rec:permiso-no") !== hoyClave()) setPedirPermiso(true);

    const revisar = () => {
      const nuevos = pendientesAhora();
      if (!nuevos.length) return;
      nuevos.forEach((r) => {
        if (soportaNotif() && Notification.permission === "granted") {
          const n = new Notification(r.titulo, { body: r.cuerpo, icon: logo, tag: r.id });
          n.onclick = () => { window.focus(); navigate(r.url); n.close(); };
        }
      });
      setAvisos((a) => [...nuevos.map((r) => ({ ...r, cuando: Date.now() })), ...a]);
    };
    revisar();
    const t = setInterval(revisar, 30000);
    return () => clearInterval(t);
  }, [uid, navigate]);

  if (!uid || pathname.startsWith("/login") || pathname.startsWith("/e/") || pathname.startsWith("/fotos/")) return null;
  if (!avisos.length && !pedirPermiso) return null;

  const quitar = (id) => setAvisos((a) => a.filter((x) => x.id !== id));

  const activar = async () => {
    setPedirPermiso(false);
    const p = await Notification.requestPermission();
    if (p === "granted") new Notification("Recordatorios activados", { body: "Te avisaremos de asistencias y bitácoras.", icon: logo, tag: "rec-activados" });
  };

  return (
    <div className="rec-pila" style={{ position: "fixed", top: 16, right: 16, zIndex: 960, display: "flex", flexDirection: "column", gap: 10, width: 340, maxWidth: "calc(100vw - 32px)" }}>
      {pedirPermiso && (
        <div className="rec-tarjeta" style={tarjeta}>
          <Campana />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="rec-titulo" style={titulo}>Activa los recordatorios</div>
            <div className="rec-cuerpo" style={cuerpo}>Recibe avisos de asistencias y bitácoras aunque estés en otra pestaña.</div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button className="btn-sys btn-pdf" style={boton} onClick={activar}>Activar</button>
              <button className="btn-sys" style={boton} onClick={() => { setPedirPermiso(false); escribir("rec:permiso-no", hoyClave()); }}>Ahora no</button>
            </div>
          </div>
        </div>
      )}
      {avisos.map((r) => (
        <div key={r.id} className="rec-tarjeta rec-aviso" style={{ ...tarjeta, cursor: "pointer" }} onClick={() => { quitar(r.id); navigate(r.url); }} title="Abrir">
          <Campana tipo={r.url} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="rec-titulo" style={titulo}>{r.titulo}</div>
            <div className="rec-cuerpo" style={cuerpo}>{r.cuerpo}</div>
            <div className="rec-pie" style={{ fontSize: 11, color: "#999", marginTop: 4 }}>
              <span className="rec-hora">{r.hora} h</span>
              <span className="rec-abrir">Abrir →</span>
            </div>
          </div>
          <button className="rec-cerrar" aria-label="Cerrar recordatorio" onClick={(e) => { e.stopPropagation(); quitar(r.id); }} style={cerrar}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      ))}
    </div>
  );
}

// ícono según a dónde lleva el recordatorio: asistencias = calendario con palomita, bitácoras = tabla con hoja, otro = campana
function Campana({ tipo = "" }) {
  const trazo = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };
  return (
    <div className="rec-ico" style={{ width: 36, height: 36, flexShrink: 0, background: "var(--acento)", color: "#fff", display: "grid", placeItems: "center" }}>
      <svg width="19" height="19" viewBox="0 0 24 24" {...trazo}>
        {tipo.startsWith("/asistencias") ? (
          <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" /></>
        ) : tipo.startsWith("/bitacora") ? (
          <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V2.8h6V4" /><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4" /></>
        ) : (
          <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>
        )}
      </svg>
    </div>
  );
}

const tarjeta = { display: "flex", gap: 12, alignItems: "flex-start", background: "#fff", border: "2px solid #111", boxShadow: "5px 5px 0 #111", padding: "12px 12px 12px 12px", fontFamily: "'Montserrat', sans-serif", animation: "rec-entra .35s cubic-bezier(.22,1,.36,1)" };
const titulo = { fontWeight: 800, fontSize: 14, color: "#111" };
const cuerpo = { fontSize: 13, color: "#555", marginTop: 2, lineHeight: 1.35 };
const boton = { padding: "6px 12px", fontSize: 12, fontWeight: 700, fontFamily: "inherit" };
const cerrar = { border: "none", background: "none", color: "#888", fontSize: 14, cursor: "pointer", padding: 0, lineHeight: 1 };

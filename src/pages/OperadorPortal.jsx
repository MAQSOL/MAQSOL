// "Soy operador": entra con su usuario y su NIP (los del QR), sin correo y sin escanear el QR.
// Solo puede marcar su entrada y su salida (foto del horómetro + número) y hacer su reporte del día,
// igual que con el bot de Telegram. Lo hace api/operador.js con la máquina que tiene asignada.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import logo from "../assets/logo.png";

const CLAVE = "maqsol_operador_token";
const ROJO = "#8F1D2C";

const campo = { width: "100%", padding: "12px", border: "2px solid #222", borderRadius: 0, fontSize: 16, boxSizing: "border-box", fontFamily: "inherit", outline: "none" };
const etiqueta = { fontSize: 11, fontWeight: 700, color: "#444", letterSpacing: 0.5, display: "block", marginBottom: 5 };
const botonGrande = (fondo = ROJO) => ({ background: fondo, color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "14px", fontWeight: 800, fontSize: 16, cursor: "pointer", letterSpacing: 0.5, boxShadow: "4px 4px 0 #111", fontFamily: "inherit", width: "100%" });
const opcion = (activa) => ({ flex: 1, padding: "10px 6px", border: "2px solid #111", background: activa ? "#111" : "#fff", color: activa ? "#fff" : "#111", fontWeight: 700, fontSize: 13.5, cursor: "pointer", fontFamily: "inherit" });

const hora12 = (h) => {
  const [hh, mm] = String(h || "").split(":").map(Number);
  if (Number.isNaN(hh)) return h || "";
  return `${hh % 12 || 12}:${String(mm || 0).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
};

// la foto del celular pesa mucho: se achica a 1280 px antes de mandarla
function achicarFoto(file, max = 1280) {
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
        resolve(c.toDataURL("image/jpeg", 0.75));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(file);
  });
}

async function llamar(cuerpo, token) {
  const r = await fetch("/api/operador", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(cuerpo),
  });
  const j = await r.json().catch(() => ({ ok: false, error: "No hay conexión con el servidor." }));
  return j;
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

export default function OperadorPortal() {
  const navigate = useNavigate();
  const [token, setToken] = useState(() => localStorage.getItem(CLAVE) || "");
  const [op, setOp] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  // entrar
  const [usuario, setUsuario] = useState("");
  const [nip, setNip] = useState("");
  // marcar
  const [foto, setFoto] = useState("");
  const [horo, setHoro] = useState("");
  const entradaFoto = useRef(null);
  // reporte
  const [comida, setComida] = useState("normal"); // normal | otra | no
  const [comidaInicio, setComidaInicio] = useState("13:00");
  const [comidaFin, setComidaFin] = useState("14:00");
  const [incidencia, setIncidencia] = useState("");
  const [trabajos, setTrabajos] = useState("");
  const [pdf, setPdf] = useState(null);

  const salir = (mensaje = "") => {
    localStorage.removeItem(CLAVE);
    setToken(""); setOp(null); setPdf(null); setFoto(""); setHoro(""); setAviso(""); setTrabajos(""); setIncidencia("");
    setError(mensaje);
  };

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    llamar({ accion: "estado" }, token).then((j) => {
      if (!vivo) return;
      if (j.ok) setOp(j.op);
      else if (j.salir) salir(j.error);
      else setError(j.error || "No se pudo cargar tu día.");
    });
    return () => { vivo = false; };
  }, [token]);

  const entrar = async (e) => {
    e.preventDefault();
    setError(""); setOcupado(true);
    const j = await llamar({ accion: "entrar", usuario, nip });
    setOcupado(false);
    if (!j.ok) return setError(j.error || "Usuario o NIP incorrecto");
    localStorage.setItem(CLAVE, j.token);
    setNip("");
    setOp(j.op);
    setToken(j.token);
  };

  const elegirFoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try { setFoto(await achicarFoto(f)); setError(""); } catch { setError("No se pudo leer la foto. Tómala otra vez."); }
  };

  const marcar = async () => {
    setError(""); setAviso("");
    if (!foto) return setError("Primero toma la foto del horómetro.");
    if (!horo.trim()) return setError("Escribe el número que marca el horómetro.");
    setOcupado(true);
    const j = await llamar({ accion: "marcar", horometro: horo, foto }, token);
    setOcupado(false);
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    setOp(j.op); setFoto(""); setHoro("");
    setAviso(`✓ ${j.tipo === "entrada" ? "Entrada" : "Salida"} marcada a las ${hora12(j.hora)}`);
  };

  const mandarReporte = async () => {
    setError(""); setAviso("");
    if (comida === "otra" && !(comidaInicio && comidaFin && comidaFin > comidaInicio)) return setError("Revisa la hora de tu comida.");
    if (trabajos.trim().length < 3) return setError("Escribe qué hiciste hoy en la obra.");
    setOcupado(true);
    const horas = comida === "normal" ? ["13:00", "14:00"] : comida === "otra" ? [comidaInicio, comidaFin] : ["", ""];
    const j = await llamar({ accion: "reporte", comidaInicio: horas[0], comidaFin: horas[1], incidencia, trabajos }, token);
    setOcupado(false);
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    setOp(j.op);
    setPdf({ base64: j.pdf, nombre: j.nombrePdf });
    setAviso(`✓ Reporte ${j.op?.reporte?.folio || ""} enviado a la oficina`);
  };

  const tarjeta = { background: "#fff", border: "3px solid #111", boxShadow: "8px 8px 0 #111", padding: "24px 20px", width: "100%", maxWidth: 420, boxSizing: "border-box" };
  const mensajes = (
    <>
      {error && <p style={{ color: "#c62828", fontSize: 14, margin: "0 0 12px", fontWeight: 600 }}>{error}</p>}
      {aviso && <p style={{ color: "#1f8b4c", fontSize: 15, margin: "0 0 12px", fontWeight: 700 }}>{aviso}</p>}
    </>
  );

  // ---- paso del día ----
  let contenido;
  if (!token || !op) {
    contenido = !token ? (
      <form onSubmit={entrar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p style={{ margin: 0, color: "#666", fontSize: 14 }}>Entra con tu <b>usuario</b> y tu <b>NIP</b> (los mismos del QR de la máquina).</p>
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
      </form>
    ) : (
      <p style={{ textAlign: "center", color: "#888" }}>{error || "Cargando tu día…"}</p>
    );
  } else {
    const tipo = !op.entrada ? "entrada" : !op.salida ? "salida" : null;
    contenido = (
      <div>
        <h2 style={{ margin: "0 0 2px", fontSize: 20 }}>Hola, {String(op.nombre || "").split(" ")[0]} 👷</h2>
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
        ) : tipo ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Marcar {tipo === "entrada" ? "ENTRADA" : "SALIDA"}</h3>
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
            <p style={{ margin: 0, fontWeight: 700 }}>Tu reporte de hoy es el <b>{op.reporte.folio}</b> ✓ ({op.reporte.horasTrabajadas || 0} h trabajadas)</p>
            {pdf && <button type="button" onClick={() => descargarPdf(pdf.base64, pdf.nombre)} style={botonGrande("#1d4f91")}>📄 Descargar mi reporte (PDF)</button>}
            <p style={{ margin: 0, color: "#888", fontSize: 13 }}>Listo por hoy. ¡Buen trabajo!</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Tu reporte de hoy</h3>
            <div>
              <label style={etiqueta}>¿TU COMIDA FUE DE 1:00 A 2:00?</label>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" style={opcion(comida === "normal")} onClick={() => setComida("normal")}>Sí, de 1 a 2</button>
                <button type="button" style={opcion(comida === "otra")} onClick={() => setComida("otra")}>Otra hora</button>
                <button type="button" style={opcion(comida === "no")} onClick={() => setComida("no")}>No comí</button>
              </div>
              {comida === "otra" && (
                <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                  <input type="time" style={campo} value={comidaInicio} onChange={(e) => setComidaInicio(e.target.value)} />
                  <span>a</span>
                  <input type="time" style={campo} value={comidaFin} onChange={(e) => setComidaFin(e.target.value)} />
                </div>
              )}
            </div>
            <div>
              <label style={etiqueta}>¿HUBO ALGUNA INCIDENCIA? (OPCIONAL)</label>
              <textarea style={{ ...campo, minHeight: 60, resize: "vertical" }} value={incidencia} onChange={(e) => setIncidencia(e.target.value)} placeholder="Déjalo vacío si no hubo" />
            </div>
            <div>
              <label style={etiqueta}>¿QUÉ HICISTE HOY EN LA OBRA?</label>
              <textarea style={{ ...campo, minHeight: 80, resize: "vertical" }} value={trabajos} onChange={(e) => setTrabajos(e.target.value)} placeholder="Ej. Excavación de zanja en el área norte" />
            </div>
            <button type="button" disabled={ocupado} onClick={mandarReporte} style={{ ...botonGrande(), opacity: ocupado ? 0.7 : 1 }}>{ocupado ? "Enviando…" : "Enviar mi reporte"}</button>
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
          <button type="button" onClick={() => navigate("/login")} style={{ marginTop: 18, background: "none", border: "none", color: "#888", textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, padding: 0 }}>
            ← Soy de oficina (entrar con correo)
          </button>
        )}
      </div>
    </div>
  );
}

// "Soy operador": entra con su usuario y su NIP (los del QR), sin correo y sin escanear el QR.
// Solo puede marcar su entrada y su salida (foto del horómetro + número) y hacer su reporte del día,
// igual que con el bot de Telegram. Lo hace api/operador.js con la máquina que tiene asignada.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import FirmaPad from "../components/FirmaPad";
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
  const [paso, setPaso] = useState(1); // preguntas del reporte, una por una (como el bot): 1 comida, 2 incidencia, 3 trabajos
  const [hayIncidencia, setHayIncidencia] = useState(null);
  const [firmaOp, setFirmaOp] = useState("");
  const [firmaSup, setFirmaSup] = useState("");
  const [supervisor, setSupervisor] = useState("");
  const [firmando, setFirmando] = useState(null); // "op" | "sup"
  const [pdf, setPdf] = useState(null);

  const salir = (mensaje = "") => {
    localStorage.removeItem(CLAVE);
    setToken(""); setOp(null); setPdf(null); setFoto(""); setHoro(""); setAviso(""); setTrabajos(""); setIncidencia(""); setPaso(1); setHayIncidencia(null); setComida("normal"); setFirmaOp(""); setFirmaSup(""); setSupervisor("");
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
    setAviso(`✓ ${j.tipo === "entrada" ? "Entrada" : "Salida"} marcada a las ${hora12(j.hora)}${j.tipo === "salida" ? ". Ahora contesta 3 preguntas para tu reporte." : ""}`);
    if (j.tipo === "salida") { setPaso(1); setHayIncidencia(null); setComida("normal"); setFirmaOp(""); setFirmaSup(""); }
  };

  const mandarReporte = async () => {
    setError(""); setAviso("");
    if (comida === "otra" && !(comidaInicio && comidaFin && comidaFin > comidaInicio)) return setError("Revisa la hora de tu comida.");
    if (trabajos.trim().length < 3) return setError("Escribe qué hiciste hoy en la obra.");
    setOcupado(true);
    const horas = comida === "normal" ? ["13:00", "14:00"] : comida === "otra" ? [comidaInicio, comidaFin] : ["", ""];
    if (!firmaOp) return setError("Falta tu firma.");
    if (supervisor.trim().length < 3) return setError("Escribe el nombre de tu supervisor.");
    if (!firmaSup) return setError("Falta la firma de tu supervisor.");
    const j = await llamar({ accion: "reporte", comidaInicio: horas[0], comidaFin: horas[1], incidencia: hayIncidencia ? incidencia : "", trabajos,
      firmaOperador: firmaOp, firmaSupervisor: firmaSup, supervisor: supervisor.trim() }, token);
    setOcupado(false);
    if (!j.ok) return j.salir ? salir(j.error) : setError(j.error);
    setOp(j.op);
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

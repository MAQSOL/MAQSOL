import { useState } from "react";
import { S } from "../pages/Administracion/estilosAdmin";
import { tokenFresco } from "../utils/sesion";
import CorreosRapidos from "./CorreosRapidos";

// Modal genérico: envía por correo un PDF generado al momento (vía /api/enviar-correo).
// generarPDF() debe devolver el PDF en base64. claveCorreo guarda el último destinatario (y la copia) usados.
// extras (opcional): más PDFs que se pueden adjuntar con su cuadrito: [{ archivo, etiqueta, generar, marcado }]
// Cada adjunto tiene un botón para descargarlo.
const bajarPDF = (b64, nombre) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = nombre + ".pdf";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};
const btnBajar = { border: "1px solid #bbb", background: "#fff", padding: "4px 10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit" };

export default function EnviarCorreoModal({ titulo = "Enviar por correo", archivo, generarPDF, extras = [], asuntoInicial = "", mensajeInicial = "", claveCorreo = "correo_ultimo", frecuentes, onClose }) {
  const [elegidos, setElegidos] = useState(() => extras.map((x) => x.marcado !== false));
  const [para, setPara] = useState(() => { try { return localStorage.getItem(claveCorreo) || ""; } catch { return ""; } });
  const [copia, setCopia] = useState(() => { try { return localStorage.getItem(claveCorreo + "_cc") || ""; } catch { return ""; } });
  const [asunto, setAsunto] = useState(asuntoInicial);
  const [mensaje, setMensaje] = useState(mensajeInicial);
  const [estado, setEstado] = useState(null); // null | "enviando" | "ok" | texto de error

  async function enviar() {
    setEstado("enviando");
    try {
      const pdfB64 = await generarPDF();
      const attachments = [{ filename: archivo + ".pdf", content: pdfB64 }];
      for (let i = 0; i < extras.length; i++) if (elegidos[i]) attachments.push({ filename: extras[i].archivo + ".pdf", content: await extras[i].generar() });
      const token = await tokenFresco();
      const r = await fetch("/api/enviar-correo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to: para.trim(), cc: copia.trim(), subject: asunto, text: mensaje, attachments }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo enviar el correo.");
      try { localStorage.setItem(claveCorreo, para.trim()); localStorage.setItem(claveCorreo + "_cc", copia.trim()); } catch { /* sin almacenamiento */ }
      setEstado("ok");
    } catch (e) {
      setEstado(e.message || "No se pudo enviar el correo.");
    }
  }

  const enviando = estado === "enviando";
  const error = estado && estado !== "ok" && !enviando ? estado : null;

  return (
    <div style={S.modalBg} onClick={enviando ? undefined : onClose}>
      <div style={{ ...S.modal, maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 18px" }}>{titulo}</h2>

        {estado === "ok" ? (
          <>
            <p style={{ color: "#1f8b4c", fontWeight: 700, fontSize: 15 }}>✓ Correo enviado a {para.trim()}</p>
            {copia.trim() && <p style={{ color: "#555", fontSize: 14, margin: "4px 0 0" }}>Con copia a {copia.trim()}</p>}
            <div style={{ textAlign: "right", marginTop: 18 }}>
              <button className="btn-sys" style={S.btn} onClick={onClose}>Cerrar</button>
            </div>
          </>
        ) : (
          <>
            <label style={S.label}>PARA (puedes poner varios separados por coma)</label>
            <input style={{ ...S.input, marginBottom: 14 }} type="text" inputMode="email" placeholder="correo@ejemplo.com" value={para} onChange={(e) => setPara(e.target.value)} autoFocus />
            <CorreosRapidos valor={para} onCambio={setPara} frecuentes={frecuentes} />

            <label style={S.label}>CON COPIA (opcional)</label>
            <input style={{ ...S.input, marginBottom: 14 }} type="text" inputMode="email" placeholder="copia@ejemplo.com" value={copia} onChange={(e) => setCopia(e.target.value)} />
            <CorreosRapidos valor={copia} onCambio={setCopia} frecuentes={frecuentes} />

            <label style={S.label}>ASUNTO</label>
            <input style={{ ...S.input, marginBottom: 14 }} value={asunto} onChange={(e) => setAsunto(e.target.value)} />

            <label style={S.label}>MENSAJE</label>
            <textarea style={{ ...S.input, minHeight: 110, resize: "vertical", marginBottom: 14 }} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />

            <label style={S.label}>{extras.length ? "ADJUNTOS" : "ADJUNTO"}</label>
            <div style={{ border: "2px solid #e3e6ea", padding: "10px 12px", marginBottom: 8, fontSize: 14, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ flex: 1, minWidth: 200 }}>📎 {archivo}.pdf <span style={{ color: "#888" }}>(se genera y adjunta automáticamente)</span></span>
              <button type="button" style={btnBajar} onClick={async () => bajarPDF(await generarPDF(), archivo)}>⬇ Descargar</button>
            </div>
            {extras.map((x, i) => (
              <div key={x.archivo} style={{ border: "2px solid #e3e6ea", padding: "10px 12px", marginBottom: 8, fontSize: 14, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", opacity: elegidos[i] ? 1 : 0.6 }}>
                <label style={{ flex: 1, minWidth: 200, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input type="checkbox" checked={!!elegidos[i]} onChange={(e) => setElegidos((v) => v.map((y, k) => (k === i ? e.target.checked : y)))} style={{ width: 17, height: 17 }} />
                  <span>📎 {x.archivo}.pdf {x.etiqueta && <span style={{ color: "#888" }}>({x.etiqueta})</span>}</span>
                </label>
                <button type="button" style={btnBajar} onClick={async () => bajarPDF(await x.generar(), x.archivo)}>⬇ Descargar</button>
              </div>
            ))}

            {error && <p style={{ color: "#c62828", fontWeight: 700, fontSize: 13.5, margin: "10px 0 0" }}>{error}</p>}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <button className="btn-sys" style={S.btnGris} onClick={onClose} disabled={enviando}>Cancelar</button>
              <button className="btn-sys" style={{ ...S.btn, opacity: enviando || !para.trim() ? 0.6 : 1 }} onClick={enviar} disabled={enviando || !para.trim()}>
                {enviando ? "Enviando…" : "Enviar correo"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

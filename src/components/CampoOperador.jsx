import { NIP_GENERAL_QR, sugerirUsuario } from "../utils/operadoresQR";

// "¿Es operador? Sí / No" + usuario para el QR (alta y edición de colaboradores)
export default function CampoOperador({ esOperador, usuario, nombre, onCambio }) {
  const opcion = (activo) => ({
    padding: "9px 22px", border: "2px solid #111", borderRadius: 0, cursor: "pointer", fontWeight: 800, fontSize: "13px",
    fontFamily: "'Montserrat',sans-serif", background: activo ? "#111" : "#fff", color: activo ? "#fff" : "#111"
  });
  return (
    <div style={{ width: "100%", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "4px" }}>
      <span style={{ fontWeight: 800, fontSize: "13px", color: "#333" }}>¿Es operador?</span>
      <button type="button" style={opcion(esOperador === true)} onClick={() => onCambio({ esOperador: true, usuarioQR: usuario || sugerirUsuario(nombre) })}>Sí</button>
      <button type="button" style={opcion(esOperador === false)} onClick={() => onCambio({ esOperador: false, usuarioQR: usuario })}>No</button>
      {esOperador === true && (
        <>
          <input
            placeholder="Usuario para el QR (ej. darwin)"
            value={usuario || ""}
            autoCapitalize="none"
            onChange={(e) => onCambio({ esOperador: true, usuarioQR: e.target.value.toLowerCase().replace(/\s/g, "") })}
            style={{ padding: "10px 12px", border: "2px solid #222", borderRadius: 0, fontSize: "14px", minWidth: "210px", fontFamily: "inherit" }}
          />
          <span style={{ fontSize: "12.5px", color: "#666" }}>NIP: <b>{NIP_GENERAL_QR}</b> (el general)</span>
        </>
      )}
    </div>
  );
}

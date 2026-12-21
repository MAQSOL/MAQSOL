// Botoncitos con los correos frecuentes para elegir con un clic (en "Para" y en "Con copia").
// El que ya está en la lista sale marcado; al tocarlo otra vez se quita.
const CORREOS_FRECUENTES = ["ftorres@maqsol.com.mx", "abalam@maqsol.com.mx"];

const listaCorreos = (txt) => String(txt || "").split(/[,;]\s*/).map((s) => s.trim()).filter(Boolean);
// pone o quita un correo de la lista escrita, sin repetir
const alternar = (txt, correo) => {
  const l = listaCorreos(txt);
  const ya = l.some((c) => c.toLowerCase() === correo.toLowerCase());
  return (ya ? l.filter((c) => c.toLowerCase() !== correo.toLowerCase()) : [...l, correo]).join(", ");
};

export default function CorreosRapidos({ valor, onCambio, frecuentes = CORREOS_FRECUENTES }) {
  const l = listaCorreos(valor).map((c) => c.toLowerCase());
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "-6px 0 14px" }}>
      {frecuentes.map((c) => {
        const activo = l.includes(c.toLowerCase());
        return (
          <button
            key={c}
            type="button"
            className={"btn-sys" + (activo ? " btn-activo" : "")}
            style={{ padding: "5px 12px", fontSize: 13, minHeight: 0 }}
            onClick={() => onCambio(alternar(valor, c))}
          >
            {activo ? "✓ " : "+ "}{c}
          </button>
        );
      })}
    </div>
  );
}

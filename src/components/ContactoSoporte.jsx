/*
 * Botones de contacto (dock) basados en:
 * From Uiverse.io by Itskrish01 - https://uiverse.io/Itskrish01/modern-mouse-31
 * MIT License, Copyright (c) Itskrish01 (itsKrish01)
 */
import "../styles/contactoDock.css";

const CONTACTO_MAQSOL = {
  correo: "abalam@maqsol.com.mx",
  whatsapp: "529982157262", // +52 998 215 7262
  whatsappTexto: "998 215 7262",
  web: "https://maqsol.com.mx",
  webTexto: "maqsol.com.mx"
};

const IconoCorreo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3h15A2.5 2.5 0 0 1 22 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18.5v-13zm2.3-.5 7.7 6.16L19.7 5H4.3zM20 6.58l-7.38 5.9a1 1 0 0 1-1.24 0L4 6.58V18.5c0 .28.22.5.5.5h15a.5.5 0 0 0 .5-.5V6.58z" />
  </svg>
);

const IconoWhatsApp = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z" />
  </svg>
);

const IconoWeb = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.93 6h-2.95a15.7 15.7 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14A8.2 8.2 0 0 1 4 12c0-.69.1-1.36.26-2h3.38a16.5 16.5 0 0 0 0 4H4.26zm.81 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 0 1 5.07 16zm2.95-8H5.07a7.99 7.99 0 0 1 4.33-3.56A15.7 15.7 0 0 0 8.02 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z" />
  </svg>
);

// equipo: texto del equipo para que el mensaje ya diga de cuál se trata
export default function ContactoSoporte({ equipo = "" }) {
  const c = CONTACTO_MAQSOL;
  const asunto = "Soporte MAQSOL" + (equipo ? " · " + equipo : "");
  const mensaje = "Hola, necesito soporte" + (equipo ? " con el equipo " + equipo : "") + ".";
  const opciones = [
    { tipo: "correo", etiqueta: "Correo", titulo: c.correo, href: "mailto:" + c.correo + "?subject=" + encodeURIComponent(asunto) + "&body=" + encodeURIComponent(mensaje), Icono: IconoCorreo },
    { tipo: "whatsapp", etiqueta: "WhatsApp", titulo: "WhatsApp " + c.whatsappTexto, href: "https://wa.me/" + c.whatsapp + "?text=" + encodeURIComponent(mensaje), Icono: IconoWhatsApp },
    { tipo: "web", etiqueta: "Página web", titulo: c.webTexto, href: c.web, Icono: IconoWeb }
  ];

  return (
    <div style={{ textAlign: "center" }}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <clipPath id="squircleClipContacto" clipPathUnits="objectBoundingBox">
            <path d="M 0,0.5 C 0,0 0,0 0.5,0 S 1,0 1,0.5 1,1 0.5,1 0,1 0,0.5" />
          </clipPath>
        </defs>
      </svg>

      <h3 style={{ margin: "0 0 4px" }}>¿Necesitas ayuda?</h3>
      <p style={{ margin: "0 0 16px", color: "#666", fontSize: 14 }}>Contáctanos o habla a soporte</p>

      <div className="dock-contacto">
        <div className="dock-contacto__fondo" />
        <div className="dock-contacto__fila">
          {opciones.map(({ tipo, etiqueta, titulo, href, Icono }) => (
            <a key={tipo} className="dock-contacto__item" href={href} target={tipo === "correo" ? undefined : "_blank"} rel="noopener noreferrer" title={titulo} aria-label={etiqueta + ": " + titulo}>
              <div className={"dock-contacto__icono dock-contacto__icono--" + tipo}>
                <Icono />
              </div>
            </a>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 14, fontSize: 13, color: "#555", lineHeight: 1.7 }}>
        <div>{c.correo}</div>
        <div>WhatsApp {c.whatsappTexto}</div>
        <div>{c.webTexto}</div>
      </div>
    </div>
  );
}

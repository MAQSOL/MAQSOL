// Íconos de línea simples (sin emojis), heredan color por currentColor.
const base = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

export function IconoCampana(props) {
  return (
    <svg {...base} {...props}>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function IconoPortapapeles(props) {
  return (
    <svg {...base} {...props}>
      <rect x="7" y="3" width="10" height="4" rx="1" />
      <path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3" />
      <path d="M9 12h6M9 16h6" />
    </svg>
  );
}

export function IconoBarras(props) {
  return (
    <svg {...base} {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

export function IconoPersonas(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <path d="M16.5 6.5a3 3 0 0 1 0 5.9" />
      <path d="M21 20c0-2.8-2-5.1-4.7-5.8" />
    </svg>
  );
}

export function IconoEquipo(props) {
  return (
    <svg {...base} {...props}>
      <rect x="2" y="9" width="13" height="8" rx="1" />
      <path d="M15 12h4l3 2.5V17h-7" />
      <circle cx="6.5" cy="18.5" r="1.6" />
      <circle cx="16.5" cy="18.5" r="1.6" />
    </svg>
  );
}

export function IconoClientes(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" />
    </svg>
  );
}

export function IconoLlaves(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="8" cy="8" r="4" />
      <path d="M11 11l9 9M16 16l3-3M19 19l2-2" />
    </svg>
  );
}

export function IconoLlave(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.6 12.4 19 4l2 2-2 2 1.5 1.5L18 12l-2-2-3.6 3.6" />
    </svg>
  );
}

export function IconoTareas(props) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 9h18" />
      <path d="M8 14l2 2 4-4" />
    </svg>
  );
}

export function IconoRayo(props) {
  return (
    <svg {...base} {...props}>
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />
    </svg>
  );
}

export function IconoReloj(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

export function IconoNube(props) {
  return (
    <svg {...base} {...props}>
      <path d="M7 18h11a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 8 8.6 4 4 0 0 0 7 18Z" />
    </svg>
  );
}

export function IconoChat(props) {
  return (
    <svg {...base} {...props}>
      <path d="M21 11.5a8.5 8.5 0 0 1-11.87 7.8L3 21l1.7-6.13A8.5 8.5 0 1 1 21 11.5Z" />
    </svg>
  );
}

export function IconoCorreo(props) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

export function IconoLapiz(props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

/** Signo de + de los botones de "agregar": el mismo trazo en todo el sistema. */
export function IconoMas({ size = 16, style, ...props }) {
  return (
    <svg {...base} width={size} height={size} strokeWidth={2.4} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 6, flexShrink: 0, ...style }} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

// candado: la hora ya quedó fija
export function IconoCandado(props) {
  return (
    <svg {...base} {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <path d="M12 15v2" />
    </svg>
  );
}

// Casco de obra a color (amarillo con franja roja MAQSOL), para el saludo del operador.
export function IconoCasco({ size = 26, style, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.2em", ...style }} {...props}>
      <path d="M5 21c0-6.6 4.9-12 11-12s11 5.4 11 12z" fill="#FFC107" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M13.2 9.4V6.6c0-.9.7-1.6 1.6-1.6h2.4c.9 0 1.6.7 1.6 1.6v2.8" fill="#FFC107" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M16 9v12" stroke="#E53935" strokeWidth="2.6" />
      <path d="M9.5 12.5c-1.3 2-2 4.3-2.1 7" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" opacity=".75" />
      <rect x="2.5" y="21" width="27" height="4" rx="2" fill="#FFB300" stroke="#111" strokeWidth="1.6" />
    </svg>
  );
}

// Manipulador telescópico a color (amarillo, pluma y llantas), para la máquina asignada.
export function IconoManipulador({ size = 22, style, ...props }) {
  return (
    <svg width={size * 1.35} height={size} viewBox="0 0 40 30" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.3em", ...style }} {...props}>
      <path d="M17 14.5 36 4" stroke="#111" strokeWidth="4.6" strokeLinecap="round" />
      <path d="M17 14.5 36 4" stroke="#FFC107" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M36 4v6.5h3" fill="none" stroke="#111" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 21v-5.5c0-.8.7-1.5 1.5-1.5H14l2-4.5h5.5c.8 0 1.5.7 1.5 1.5V21z" fill="#FFC107" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M17 11h4v4h-5.2z" fill="#BFE3F5" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="3" y="18" width="20" height="2.4" fill="#E53935" />
      <circle cx="8" cy="24" r="4.2" fill="#333" stroke="#111" strokeWidth="1.4" />
      <circle cx="8" cy="24" r="1.6" fill="#bbb" />
      <circle cx="19.5" cy="24" r="4.2" fill="#333" stroke="#111" strokeWidth="1.4" />
      <circle cx="19.5" cy="24" r="1.6" fill="#bbb" />
    </svg>
  );
}

// Hoja con renglones y pluma firmando (hoja de asistencia para firmar).
export function IconoHojaFirma({ size = 20, style, ...props }) {
  return (
    <svg className="icono-color" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.2em", ...style }} {...props}>
      <path d="M5 2.8h9.5L19 7.3v13.9H5z" fill="#fff" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14.5 2.8v4.5H19" fill="#e9e9e9" stroke="#111" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M7.8 9.5h6.4M7.8 12.5h8.4" stroke="#9a9a9a" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M7.6 18.2c1-1.6 1.9-1.6 2.3-.4.4 1.1 1.2 1.1 2-.2" fill="none" stroke="#1d4f91" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M13.4 18.6l7.2-7.2 2 2-7.2 7.2-2.6.6z" fill="#C62828" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M19.2 12.8l2 2" stroke="#111" strokeWidth="1.3" />
    </svg>
  );
}

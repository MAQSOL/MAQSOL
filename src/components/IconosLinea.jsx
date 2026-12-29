// Íconos de línea minimalistas: heredan el color del texto (currentColor)
const props = ({ size = 18, style, ...resto }) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  style: { display: "inline-block", verticalAlign: "-0.2em", flexShrink: 0, ...style },
  ...resto
});

// Hoja con firma
export function IconoFirmaLinea(p) {
  return (
    <svg {...props(p)}>
      <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" />
      <path d="M14 3v5h5" />
      <path d="M8 12h5" />
      <path d="M8 17c.9-1.4 1.7-1.4 2.1-.3.4 1 1.1 1 1.9-.1.5-.7 1.1-.9 1.8-.3" />
    </svg>
  );
}

// Nota (observaciones)
export function IconoNotaLinea(p) {
  return (
    <svg {...props(p)}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V14l-6 6H5.5A1.5 1.5 0 0 1 4 18.5z" />
      <path d="M14 20v-4.5a1.5 1.5 0 0 1 1.5-1.5H20" />
      <path d="M8 9h8M8 12.5h5" />
    </svg>
  );
}

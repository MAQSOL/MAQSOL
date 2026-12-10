// Tablero (Panel Ejecutivo) personal de cada usuario: qué widgets ve, en qué orden y de qué color.
// Se guarda en la cuenta del usuario (Supabase auth → user_metadata.tablero), así cada quien tiene
// el suyo y lo ve igual en cualquier computadora o celular.

export const WIDGETS = {
  alertas: { nombre: "Alertas y Noticias", descripcion: "Mantenimientos próximos o vencidos", ruta: "/internos" },
  pendientes: { nombre: "Pendientes", descripcion: "Pendientes del equipo y tareas abiertas", ruta: "/tareas" },
  misTareas: { nombre: "Mis tareas", descripcion: "Solo las tareas asignadas a ti", ruta: "/tareas" },
  rentas: { nombre: "Rentas por Mes", descripcion: "Cotizaciones de renta de los últimos 6 meses", ruta: "/alquileres" },
  asistencias: { nombre: "Asistencias de la Semana", descripcion: "Quién vino esta semana y registro rápido", ruta: "/asistencias" },
  accesos: { nombre: "Accesos Directos", descripcion: "OneDrive, WhatsApp Web y Outlook", ruta: null },
  actividad: { nombre: "Actividad Reciente", descripcion: "Últimos avances en Tareas", ruta: "/tareas" },
  notas: { nombre: "Mis notas", descripcion: "Notas que solo ves tú", ruta: null }
};

// "" = color del sistema (el de tu perfil)
export const COLORES_WIDGET = [
  { valor: "", nombre: "Color del sistema" },
  { valor: "#c62828", nombre: "Rojo" },
  { valor: "#e65100", nombre: "Naranja" },
  { valor: "#b38600", nombre: "Mostaza" },
  { valor: "#2e7d32", nombre: "Verde" },
  { valor: "#00838f", nombre: "Turquesa" },
  { valor: "#1565c0", nombre: "Azul" },
  { valor: "#6a1b9a", nombre: "Morado" },
  { valor: "#ad1457", nombre: "Rosa" },
  { valor: "#455a64", nombre: "Gris" },
  { valor: "#111111", nombre: "Negro" }
];

export const MAX_NOTAS = 2000;

const ORDEN_INICIAL = ["alertas", "pendientes", "rentas", "asistencias", "accesos", "actividad"];
export const tableroInicial = () => ({ v: 1, widgets: ORDEN_INICIAL.map((tipo) => ({ tipo, color: "" })), notas: "" });

const colorValido = (c) => COLORES_WIDGET.some((x) => x.valor === c);

// Limpia lo guardado: solo widgets que existen, sin repetidos y con colores de la lista
export function normalizarTablero(guardado) {
  if (!guardado || typeof guardado !== "object" || !Array.isArray(guardado.widgets)) return tableroInicial();
  const vistos = new Set();
  const widgets = guardado.widgets
    .filter((w) => w && WIDGETS[w.tipo] && !vistos.has(w.tipo) && vistos.add(w.tipo))
    .map((w) => ({ tipo: w.tipo, color: colorValido(w.color) ? w.color : "" }));
  return { v: 1, widgets, notas: typeof guardado.notas === "string" ? guardado.notas.slice(0, MAX_NOTAS) : "" };
}

// Frase motivacional del día: le llega a cada operador en cuanto marca su entrada (bot de Telegram y app
// "Soy operador"). Es la misma para todos ese día y cambia cada día.
export const FRASES_OPERADOR = [
  "Cada día bien hecho construye algo que dura años. ¡Vamos con todo!",
  "La seguridad primero: el mejor trabajo es el que termina sin accidentes.",
  "Tu experiencia mueve la obra. ¡Que sea un gran día!",
  "Un buen operador cuida su máquina, a su equipo y a sí mismo.",
  "Paso a paso, carga por carga, así se levantan las grandes obras.",
  "Hoy es una nueva oportunidad para hacerlo mejor que ayer.",
  "El trabajo bien hecho habla por ti. ¡Éxito en tu jornada!",
  "Concentración y calma: con eso cualquier maniobra sale bien.",
  "Revisa, asegura y opera. Así trabajan los mejores.",
  "Tu esfuerzo de hoy es el orgullo de mañana.",
  "La constancia vence lo que la prisa no alcanza.",
  "Detrás de cada obra terminada hay operadores como tú. ¡Gracias!",
  "Trabaja con cuidado: en casa te esperan.",
  "Lo que se hace con ganas sale mejor. ¡Arriba ese ánimo!",
  "Un día a la vez, una tarea a la vez, siempre con seguridad.",
  "Las grandes cosas se construyen con disciplina de todos los días.",
  "Tu máquina es tu herramienta y tú eres el que hace la diferencia.",
  "Empieza con buena actitud y el día se acomoda solo.",
  "Orden, limpieza y seguridad: la base de un buen trabajo.",
  "Cada hora bien trabajada cuenta. ¡Vamos por un gran día!",
  "El mejor operador no es el más rápido, es el que no tiene accidentes.",
  "Hoy también das lo mejor de ti. ¡Así se hace!",
  "Trabajo en equipo: juntos llegamos más lejos.",
  "Si tienes duda, pregunta. Si hay riesgo, detente. Así cuidamos a todos.",
  "Tu compromiso mueve a MAQSOL. ¡Buena jornada!",
  "La calidad no es casualidad: es lo que haces cuando nadie te ve.",
  "Hoy es buen día para hacer las cosas bien.",
  "Con paciencia y precisión, todo sale mejor.",
  "Cuida cada detalle: ahí está la diferencia.",
  "Que tu trabajo de hoy sea motivo de orgullo. ¡Adelante!",
];

// al terminar la jornada (reporte enviado, o salida del personal operativo)
export const CIERRES_OPERADOR = [
  "¡Excelente trabajo hoy, {nombre}! 👏 Descansa, te lo ganaste. Nos vemos en el siguiente turno.",
  "¡Buen turno, {nombre}! 💪 Gracias por tu esfuerzo. Descansa y llega con todo mañana.",
  "¡Jornada terminada, {nombre}! 🙌 Excelente trabajo. Ve con cuidado y descansa.",
  "¡Gracias por tu trabajo de hoy, {nombre}! 👷 Descansa bien, buen turno.",
  "¡Misión cumplida, {nombre}! ✅ Excelente día. Descansa y disfruta a tu familia.",
];
export function cierreDelDia(fechaISO, nombre) {
  const [a, m, d] = String(fechaISO || "").split("-").map(Number);
  const dia = a && m && d ? Math.floor(Date.UTC(a, m - 1, d) / 86400000) : Math.floor(Date.now() / 86400000);
  return CIERRES_OPERADOR[((dia % CIERRES_OPERADOR.length) + CIERRES_OPERADOR.length) % CIERRES_OPERADOR.length].replace("{nombre}", nombre || "");
}

// fecha "AAAA-MM-DD" → la frase de ese día
export function fraseDelDia(fechaISO) {
  const [a, m, d] = String(fechaISO || "").split("-").map(Number);
  const dia = a && m && d ? Math.floor(Date.UTC(a, m - 1, d) / 86400000) : Math.floor(Date.now() / 86400000);
  return FRASES_OPERADOR[((dia % FRASES_OPERADOR.length) + FRASES_OPERADOR.length) % FRASES_OPERADOR.length];
}

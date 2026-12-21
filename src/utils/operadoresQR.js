// Operadores que marcan asistencia desde el QR del equipo: entran con su usuario + el NIP general.
// (El NIP real se guarda cifrado en Supabase: supabase/asistencia_qr.sql.)
export const NIP_GENERAL_QR = "2018";

const sinAcentos = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "");

// "José Ángel Pool" → "jose"
export const sugerirUsuario = (nombre) =>
  sinAcentos((nombre || "").trim().split(/\s+/)[0]).toLowerCase().replace(/[^a-z0-9._-]/g, "");

// null si el usuario sirve; si no, el texto del problema
export const errorUsuarioQR = (usuario, id, lista) => {
  const u = (usuario || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(u)) return "El usuario del QR debe tener de 3 a 20 letras o números, sin espacios ni acentos (ej. darwin).";
  const otro = lista.find((c) => c.id !== id && !c.baja && c.esOperador && (c.usuarioQR || "").trim().toLowerCase() === u);
  if (otro) return `El usuario "${u}" ya lo tiene ${otro.nombre}. Elige otro.`;
  return null;
};

// para saber si un empleado (Documentos de personal) ya está en Asistencias
export const mismoNombre = (a, b) => {
  const n = (t) => sinAcentos(t).toLowerCase().replace(/\s+/g, " ").trim();
  return !!n(a) && n(a) === n(b);
};

// Asistencia por QR (tabla asistencias_qr): un día con marcas y si la oficina ya lo confirmó.
// pideCorreccion: el operador dio "Contactar a soporte" (solo un administrador lo ajusta y confirma).
export const pideCorreccion = (r) => !!(r && r.solicitudCorreccion);
export const tieneQR = (r) => !!(r && (r.entrada || r.salida || r.solicitudCorreccion));
// "Incorrecto" (lo marcó la oficina): ya no está pendiente, pero tampoco pasa a la asistencia
export const pendienteQR = (r) => tieneQR(r) && ((r.confirmado !== true && !r.incorrecto) || pideCorreccion(r));
export const puedeEntrarQR = (c) => c.esOperador === true && !!(c.usuarioQR || "").trim();

// ¿el puesto es de operador? ("Operador", "Op. de maquinaria", "Operador de maquinaria"…)
export const pareceOperador = (puesto) => /operador|^\s*op\b|maquinaria/i.test(puesto || "");

// Rol: lo elige el administrador en la ficha. Solo los operadores llevan máquina y firman carta responsiva.
// Si todavía no se ha elegido, se sugiere uno (por puesto o por tipo) hasta que lo confirmen.
export const ROLES = [["operador", "Operador"], ["tecnico", "Técnico"], ["administrativo", "Administrativo"], ["otro", "Otro"]];
export const rolDe = (c) => {
  if (c && ROLES.some(([v]) => v === c.rol)) return c.rol;
  const p = c?.puesto || "";
  if (/t[eé]cnic|mec[aá]nic|electric|soldad/i.test(p)) return "tecnico";
  if (pareceOperador(p)) return "operador";
  if (c?.tipo === "oficina" || /administ|contad|recursos|oficina|secretar|gerent|direct/i.test(p)) return "administrativo";
  return c?.esOperador === true ? "operador" : "otro";
};
export const esDeOperador = (c) => rolDe(c) === "operador";

// Tipo de empleado: "oficina" se pasa lista por quincena; "operativo" (o sin tipo, como los de antes), por semana
export const tipoDe = (c) => (c && c.tipo === "oficina" ? "oficina" : "operativo");

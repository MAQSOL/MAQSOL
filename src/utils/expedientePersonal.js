// Expediente de cada empleado (tabla "personal" + archivos en el bucket "personal").
// Lo usan la ficha del colaborador y la ventana del expediente en Asistencias.

export const BUCKET = "personal";
export const MAX_MB = 15;

export const DOCUMENTOS = [
  // — Los 7 más importantes —
  { clave: "curp", nombre: "CURP" },
  { clave: "ine", nombre: "INE (frente y vuelta)" },
  { clave: "nss", nombre: "Número de seguridad social (IMSS)" },
  { clave: "rfc", nombre: "Constancia de situación fiscal (RFC)" },
  { clave: "acta", nombre: "Acta de nacimiento" },
  { clave: "caratulaBancaria", nombre: "Carátula bancaria" },
  { clave: "contrato", nombre: "Contrato laboral firmado", opcional: true },
  // — Complementarios —
  { clave: "domicilio", nombre: "Comprobante de domicilio", opcional: true },
  { clave: "ficha", nombre: "Ficha de datos personales firmada", opcional: true },
  { clave: "estudios", nombre: "Comprobante de estudios", opcional: true },
  { clave: "medico", nombre: "Certificado médico", opcional: true },
  { clave: "antecedentes", nombre: "Carta de antecedentes no penales", opcional: true },
  // — Opcionales —
  { clave: "licencia", nombre: "Licencia de conducir (operadores)", opcional: true },
  { clave: "recomendacion", nombre: "Cartas de recomendación", opcional: true },
  { clave: "responsiva", nombre: "Carta responsiva de equipo firmada", opcional: true },
  { clave: "fotos", nombre: "Fotografías tamaño infantil", opcional: true }
];

export const ESTADOS_CIVILES = ["Soltero(a)", "Casado(a)", "Unión libre", "Divorciado(a)", "Viudo(a)"];
export const SANGRE = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
export const PARENTESCOS_FAMILIA = ["Cónyuge / Pareja", "Mamá", "Papá", "Hermano(a)", "Hijo(a)", "Abuelo(a)", "Tío(a)", "Otro familiar"];

export const EMPLEO = { empresa: "", puesto: "", desde: "", hasta: "", duracion: "", motivo: "", telefono: "" };

export const NUEVO = {
  id: "", nombre: "", puesto: "", fechaIngreso: "", fechaNacimiento: "", lugarNacimiento: "", estadoCivil: "",
  tipoSangre: "", alergias: "", condicionesMedicas: "", curp: "", rfc: "", nss: "", ine: "", licencia: "", licenciaVence: "",
  escolaridad: "", domicilio: "", telefono: "", correo: "",
  familiarParentesco: "Cónyuge / Pareja", conyugeNombre: "", conyugeTelefono: "", hijos: [],
  beneficiarioNombre: "", beneficiarioParentesco: "", beneficiarioTelefono: "", beneficiarioCorreo: "", beneficiarioDireccion: "",
  emergenciaNombre: "", emergenciaParentesco: "", emergenciaTelefono: "",
  empleos: [{ ...EMPLEO }, { ...EMPLEO }],
  codigoPostal: "", infonavit: "NO", infonavitNumero: "", fonacot: "NO", fonacotNumero: "",
  ultimoEmpleo: "", ultimoPuesto: "", banco: "", cuenta: "", clabe: "", tarjeta: "",
  emergenciaCorreo: "", emergencia2Nombre: "", emergencia2Parentesco: "", emergencia2Telefono: "", emergencia2Correo: "",
  sueldoBase: "", tipoNomina: "Semanal", horario: "08:00 A 18:00 HRS", horarioSabado: "08:00 A 13:00 HRS", horarioComida: "1:00 A 14:00 HRS",
  lugarTrabajo: "Paseo Del Real Sur 313 Mza 103 lote 14 C.P. 77533 Benito Juarez",
  documentos: {}, noAplica: {}, notas: ""
};

export const rutaUnica = (id, clave, nombre) => {
  const ext = (nombre.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${id}/${clave}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
};

export function estadoDocs(persona, nuevos = {}, quitar = []) {
  const requeridos = DOCUMENTOS.filter((d) => !d.opcional && !persona.noAplica?.[d.clave]);
  const tiene = (clave) =>
    (persona.documentos?.[clave] || []).filter((a) => !quitar.includes(a.path)).length + (nuevos[clave] || []).length > 0;
  const faltan = requeridos.filter((d) => !tiene(d.clave));
  return { faltan, completos: requeridos.length - faltan.length, total: requeridos.length, tiene };
}

// "Oficina" se paga quincenal; "Operativo", semanal
export const tipoNominaDe = (tipo) => (tipo === "oficina" ? "Quincenal" : "Semanal");

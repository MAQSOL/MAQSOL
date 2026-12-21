import jsPDF from "jspdf";
import { LOGO_MAQSOL_TRANSPARENTE, LOGO_MAQSOL_TRANSPARENTE_RELACION } from "./logoMaqsolTransparente.js";

/*
 * Hoja semanal de asistencia PARA FIRMAR (formato de nómina de MAQSOL).
 * Carta horizontal. Por trabajador: un renglón delgado con su horario y T.E. de cada día,
 * y abajo un renglón alto en blanco para que firme cada día. Domingo = DESCANSO.
 *
 * trabajadores: [{ numNomina, nombre, puesto, entrada: "08:00", salida: "18:00", salidaSabado: "13:00" }]
 * lunes: Date del lunes de la semana · semana: número de semana
 */

export const EMPRESA = "MAQUINARIA SOPORTE Y LOGISTICA SA DE CV";
export const RFC_EMPRESA = "MSL181010L67";
export const JORNADA_HORAS = 8; // lo que pase de 8 horas entre semana es tiempo extra
export const HORARIO_BASE = { entrada: "08:00", salida: "18:00", salidaSabado: "13:00" };

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const DIAS = ["LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES", "SABADO", "DOMINGO"];

// diseño minimalista: blanco, grises y una sola línea de acento (rojo MAQSOL)
const TEXTO = [28, 28, 28];
const GRIS = [90, 90, 90];
const LINEA = [208, 208, 208];
const FONDO = [224, 224, 224];
const ACENTO = [200, 16, 46];

const aMin = (h) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(h || "").trim());
  return m ? +m[1] * 60 + +m[2] : null;
};

/** Horas extra de un día entre semana: lo que pase de 8 h entre la entrada y la salida (redondeado). */
export function extraDelDia(entrada, salida) {
  const a = aMin(entrada), b = aMin(salida);
  if (a === null || b === null || b <= a) return 0;
  return Math.max(0, Math.round((b - a) / 60 - JORNADA_HORAS));
}

/** Trabajadores para la hoja con lo guardado en su ficha (No. de nómina, nombre de nómina, horario), en orden de nómina. */
export function trabajadoresHoja(colaboradores) {
  return colaboradores
    .filter((c) => !c.baja)
    .map((c) => ({
      numNomina: c.numNomina || "",
      nombre: c.nombreNomina || (c.nombre || "").toUpperCase(),
      puesto: c.puesto || "",
      entrada: c.horarioFirma?.entrada || HORARIO_BASE.entrada,
      salida: c.horarioFirma?.salida || HORARIO_BASE.salida,
      salidaSabado: c.horarioFirma?.salidaSabado || HORARIO_BASE.salidaSabado,
    }))
    .sort((a, b) => (parseInt(a.numNomina, 10) || 9999) - (parseInt(b.numNomina, 10) || 9999) || a.nombre.localeCompare(b.nombre));
}

export const nombreArchivoHoja = (semana, lunes) => `FIRMAS-ASISTENCIA-SEMANA${semana}-${lunes.getFullYear()}`;

/**
 * Fecha que va arriba de la hoja: el día en que se genera. Si se genera ya pasado el mes de la semana
 * (ej. la semana del 24 de noviembre se saca el 3 de diciembre), va el último día de ese mes.
 */
export function fechaDeHoja(lunes, generado = new Date()) {
  const hoy = new Date(generado.getFullYear(), generado.getMonth(), generado.getDate());
  const finMes = new Date(lunes.getFullYear(), lunes.getMonth() + 1, 0);
  return hoy > finMes ? finMes : hoy;
}

export const fechaLargaMX = (d) => `${d.getDate()} DE ${MESES[d.getMonth()]} DE ${d.getFullYear()}`;

/** "PERIODO DEL 14 AL 20 DE DICIEMBRE DE 2026" (o "DEL 28 DE DICIEMBRE DE 2026 AL 3 DE ENERO DE 2027"). */
export function periodoTexto(lunes) {
  const dom = new Date(lunes); dom.setDate(lunes.getDate() + 6);
  if (lunes.getMonth() === dom.getMonth()) return `PERIODO DEL ${lunes.getDate()} AL ${fechaLargaMX(dom)}`;
  if (lunes.getFullYear() === dom.getFullYear()) return `PERIODO DEL ${lunes.getDate()} DE ${MESES[lunes.getMonth()]} AL ${fechaLargaMX(dom)}`;
  return `PERIODO DEL ${fechaLargaMX(lunes)} AL ${fechaLargaMX(dom)}`;
}

export function hojaFirmasAsistenciaPDF({ trabajadores = [], lunes, semana, descargar = true, nombreArchivo, generado = new Date() }) {
  const doc = new jsPDF({ unit: "mm", format: "letter", orientation: "landscape", compress: true });
  const W = 279.4, H = 215.9, M = 8;
  const ancho = W - M * 2;

  // columnas: No | NUM NOM | NOMBRE | PUESTO | 7 × (día + T.E.) | TOTAL DÍAS | TOTAL T.EXT
  const wNo = 6.5, wNum = 8.5, wNom = 30, wPue = 26, wTot = 9.5;
  const wDiaPar = (ancho - wNo - wNum - wNom - wPue - wTot * 2) / 7;
  const wTE = 5, wDia = wDiaPar - wTE;
  const xNo = M, xNum = xNo + wNo, xNom = xNum + wNum, xPue = xNom + wNom, xDias = xPue + wPue;
  const xDia = (i) => xDias + i * wDiaPar;
  const xTotD = xDias + wDiaPar * 7, xTotE = xTotD + wTot;

  const fechas = Array.from({ length: 7 }, (_, i) => { const d = new Date(lunes); d.setDate(lunes.getDate() + i); return d; });

  const caja = (x, y, w, h, fondo) => {
    doc.setDrawColor(...LINEA);
    doc.setLineWidth(0.15);
    if (fondo) { doc.setFillColor(...fondo); doc.rect(x, y, w, h, "FD"); } else doc.rect(x, y, w, h);
  };
  // texto centrado que se achica para caber (y parte en renglones si hace falta)
  const texto = (t, x, y, w, h, { sz = 8, bold = false, color = TEXTO, lineas = 1 } = {}) => {
    t = String(t ?? "");
    if (!t) return;
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setTextColor(...color);
    let s = sz, partes;
    for (;;) {
      doc.setFontSize(s);
      partes = lineas > 1 ? doc.splitTextToSize(t, w - 1.8) : [t];
      const cabe = partes.length <= lineas && partes.every((p) => doc.getTextWidth(p) <= w - 1.4);
      if (cabe || s <= 4.5) break;
      s -= 0.25;
    }
    partes = partes.slice(0, lineas);
    const alto = s * 0.3528 * 1.18;
    const y0 = y + h / 2 - (alto * partes.length) / 2 + alto * 0.76;
    partes.forEach((p, k) => doc.text(p, x + w / 2, y0 + k * alto, { align: "center" }));
  };
  const linea = (txt, x, y, { sz = 8, bold = false, color = TEXTO, align = "left", espacio = 0 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(sz);
    doc.setTextColor(...color);
    if (espacio && align === "right") { x -= doc.getTextWidth(txt) + espacio * (txt.length - 1); align = "left"; }
    doc.text(txt, x, y, { align, charSpace: espacio });
  };

  const H_FILA_HORARIO = 5, H_FILA_FIRMA = 22;
  const H_BLOQUE = H_FILA_HORARIO + H_FILA_FIRMA;
  const ALTO_ENC = 31; // del inicio del encabezado al primer renglón de la tabla

  const encabezado = (y0) => {
    // logo y empresa a la izquierda
    const hLogo = 15, wLogo = hLogo * LOGO_MAQSOL_TRANSPARENTE_RELACION;
    try { doc.addImage(LOGO_MAQSOL_TRANSPARENTE, "PNG", M + 1, y0, wLogo, hLogo); } catch { /* sin logo */ }
    const xt = M + wLogo + 6;
    linea(EMPRESA, xt, y0 + 5, { sz: 12.5, bold: true });
    linea("RFC " + RFC_EMPRESA, xt, y0 + 9.6, { sz: 7.5, color: GRIS, espacio: 0.2 });
    linea(`Asistencias de la semana ${semana}  ·  ${periodoTexto(lunes).charAt(0) + periodoTexto(lunes).slice(1).toLowerCase()}`, xt, y0 + 14.2, { sz: 8.5 });
    // semana y fecha a la derecha
    const xr = W - M;
    linea("SEMANA", xr, y0 + 2.6, { sz: 6.5, bold: true, color: GRIS, align: "right", espacio: 0.9 });
    linea(String(semana), xr, y0 + 12.2, { sz: 30, bold: true, align: "right" });
    linea(fechaLargaMX(fechaDeHoja(lunes, generado)), xr, y0 + 17, { sz: 7, color: GRIS, align: "right", espacio: 0.3 });
    // línea de acento
    doc.setDrawColor(...ACENTO); doc.setLineWidth(0.6); doc.line(M, y0 + 19.5, W - M, y0 + 19.5);

    // encabezado de la tabla
    const yT = y0 + ALTO_ENC;
    const y = yT - 9.5;
    const hT = 9.5;
    const cab = (t, x, w, opt = {}) => { caja(x, y, w, hT, FONDO); texto(t, x, y, w, hT, { sz: 6.2, bold: true, color: GRIS, lineas: 2, ...opt }); };
    cab("No.", xNo, wNo);
    cab("NÓM.", xNum, wNum);
    cab("NOMBRE DEL TRABAJADOR", xNom, wNom);
    cab("PUESTO", xPue, wPue);
    DIAS.forEach((d, i) => {
      caja(xDia(i), y, wDia, hT, FONDO);
      texto(d, xDia(i), y + 0.6, wDia, hT / 2, { sz: 6.2, bold: true, color: GRIS });
      texto(String(fechas[i].getDate()), xDia(i), y + hT / 2 - 0.4, wDia, hT / 2, { sz: 8.5, bold: true });
      cab("T.E.", xDia(i) + wDia, wTE, { sz: 5.4, lineas: 1 });
    });
    cab("DÍAS", xTotD, wTot);
    cab("T.E. TOTAL", xTotE, wTot, { sz: 5.6 });
    return yT;
  };

  const pie = (pag, total) => {
    linea("Cada trabajador firma el día que asistió  ·  T.E. = tiempo extra en horas  ·  Domingo: descanso", M, H - 5, { sz: 6.8, color: GRIS });
    linea(`Hoja ${pag} de ${total}`, W - M, H - 5, { sz: 6.8, color: GRIS, align: "right" });
  };

  const filas = trabajadores.length ? trabajadores : [];
  // zona útil entre el margen de arriba y el pie; cada hoja se centra a lo alto dentro de ella
  const ARRIBA = 8, ABAJO = H - 10;
  const porHoja = Math.max(1, Math.floor((ABAJO - ARRIBA - ALTO_ENC) / H_BLOQUE));
  const totalHojas = Math.max(1, Math.ceil(filas.length / porHoja));

  for (let h = 0; h < totalHojas; h++) {
    if (h > 0) doc.addPage();
    const enHoja = Math.min(porHoja, filas.length - h * porHoja);
    const alto = ALTO_ENC + Math.max(1, enHoja) * H_BLOQUE;
    let y = encabezado(ARRIBA + Math.max(0, (ABAJO - ARRIBA - alto) / 2));
    filas.slice(h * porHoja, (h + 1) * porHoja).forEach((t, k) => {
      const n = h * porHoja + k + 1;
      const ent = t.entrada || HORARIO_BASE.entrada, sal = t.salida || HORARIO_BASE.salida, salSab = t.salidaSabado || HORARIO_BASE.salidaSabado;
      const te = extraDelDia(ent, sal);
      // datos del trabajador (ocupan los dos renglones)
      caja(xNo, y, wNo, H_BLOQUE); texto(String(n), xNo, y, wNo, H_BLOQUE, { sz: 7.5, color: GRIS });
      caja(xNum, y, wNum, H_BLOQUE); texto(t.numNomina || "", xNum, y, wNum, H_BLOQUE, { sz: 8 });
      caja(xNom, y, wNom, H_BLOQUE); texto(String(t.nombre || "").toUpperCase(), xNom, y, wNom, H_BLOQUE, { sz: 7.4, bold: true, lineas: 3 });
      caja(xPue, y, wPue, H_BLOQUE); texto(String(t.puesto || "").toUpperCase(), xPue, y, wPue, H_BLOQUE, { sz: 6.4, color: GRIS, lineas: 4 });
      // renglón del horario (gris, discreto) y renglón en blanco para la firma
      for (let i = 0; i < 7; i++) {
        const dom = i === 6, sab = i === 5;
        caja(xDia(i), y, wDia, H_FILA_HORARIO, dom ? FONDO : null);
        texto(dom ? "—" : `${ent} – ${sab ? salSab : sal}`, xDia(i), y, wDia, H_FILA_HORARIO, { sz: 6, color: GRIS });
        caja(xDia(i) + wDia, y, wTE, H_FILA_HORARIO, dom ? FONDO : null);
        texto(String(dom || sab ? 0 : te), xDia(i) + wDia, y, wTE, H_FILA_HORARIO, { sz: 6, color: GRIS });
        caja(xDia(i), y + H_FILA_HORARIO, wDia, H_FILA_FIRMA, dom ? FONDO : null);
        if (dom) texto("DESCANSO", xDia(i), y + H_FILA_HORARIO, wDia, H_FILA_FIRMA, { sz: 6.5, color: GRIS });
        caja(xDia(i) + wDia, y + H_FILA_HORARIO, wTE, H_FILA_FIRMA, dom ? FONDO : null);
      }
      caja(xTotD, y, wTot, H_BLOQUE); texto("6", xTotD, y, wTot, H_BLOQUE, { sz: 10, bold: true });
      caja(xTotE, y, wTot, H_BLOQUE); texto(String(te * 5), xTotE, y, wTot, H_BLOQUE, { sz: 10, bold: true });
      y += H_BLOQUE;
    });
    pie(h + 1, totalHojas);
  }

  const archivo = (nombreArchivo || nombreArchivoHoja(semana, lunes)) + ".pdf";
  if (descargar) doc.save(archivo);
  return doc.output("datauristring").split(",")[1];
}

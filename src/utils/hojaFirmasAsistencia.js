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

const NEGRO = [20, 20, 20];
const BORDE = [90, 90, 90];
const LILA = [222, 206, 240];
const VERDE = [214, 234, 196];
const AMARILLO = [255, 224, 130];
const NARANJA = [244, 177, 131];
const DURAZNO = [251, 212, 180];
const AZUL = [197, 220, 240];
const AMARILLO_TOT = [255, 236, 170];
const ROJO_TX = [192, 0, 0];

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
  const W = 279.4, H = 215.9, M = 6;
  const ancho = W - M * 2;

  // columnas: No | NUM NOM | NOMBRE | PUESTO | 7 × (día + T.E.) | TOTAL DÍAS | TOTAL T.EXT
  const wNo = 6.5, wNum = 8.5, wNom = 38, wPue = 31, wTot = 9.5;
  const wDiaPar = (ancho - wNo - wNum - wNom - wPue - wTot * 2) / 7;
  const wTE = 6, wDia = wDiaPar - wTE;
  const xNo = M, xNum = xNo + wNo, xNom = xNum + wNum, xPue = xNom + wNom, xDias = xPue + wPue;
  const xDia = (i) => xDias + i * wDiaPar;
  const xTotD = xDias + wDiaPar * 7, xTotE = xTotD + wTot;

  const fechas = Array.from({ length: 7 }, (_, i) => { const d = new Date(lunes); d.setDate(lunes.getDate() + i); return d; });
  const anio = String(lunes.getFullYear());

  const caja = (x, y, w, h, fondo) => {
    doc.setDrawColor(...BORDE);
    doc.setLineWidth(0.2);
    if (fondo) { doc.setFillColor(...fondo); doc.rect(x, y, w, h, "FD"); } else doc.rect(x, y, w, h);
  };
  // texto centrado que se achica para caber (y parte en renglones si hace falta)
  const texto = (t, x, y, w, h, { sz = 8, bold = false, color = NEGRO, lineas = 1 } = {}) => {
    t = String(t ?? "");
    if (!t) return;
    doc.setFont("times", bold ? "bold" : "normal");
    doc.setTextColor(...color);
    let s = sz, partes;
    for (;;) {
      doc.setFontSize(s);
      partes = lineas > 1 ? doc.splitTextToSize(t, w - 1.6) : [t];
      const cabe = partes.length <= lineas && partes.every((p) => doc.getTextWidth(p) <= w - 1.2);
      if (cabe || s <= 4.5) break;
      s -= 0.25;
    }
    partes = partes.slice(0, lineas);
    const alto = s * 0.3528 * 1.12;
    const y0 = y + h / 2 - (alto * partes.length) / 2 + alto * 0.78;
    partes.forEach((p, k) => doc.text(p, x + w / 2, y0 + k * alto, { align: "center" }));
  };

  const H_FILA_HORARIO = 5.2, H_FILA_FIRMA = 22;
  const H_BLOQUE = H_FILA_HORARIO + H_FILA_FIRMA;

  const encabezado = () => {
    const y0 = 7;
    const hA = 12, hB = 6.5, hC = 6.5;
    const xDer = xDia(5) - 2;          // empieza la zona de la derecha (SEMANA / fecha)
    const wAnio = 7;
    const xAnio = W - M - wAnio;
    // logo
    // logo más chico y centrado en su cuadro
    const wCaja = xPue - M, hCaja = hA + hB + hC;
    const hLogo = hCaja - 7;
    const wLogo = hLogo * LOGO_MAQSOL_TRANSPARENTE_RELACION;
    try { doc.addImage(LOGO_MAQSOL_TRANSPARENTE, "PNG", M + (wCaja - wLogo) / 2, y0 + (hCaja - hLogo) / 2, wLogo, hLogo); } catch { /* sin logo */ }
    caja(M, y0, xPue - M, hA + hB + hC);
    // razón social y RFC
    caja(xPue, y0, xDer - xPue, hA);
    texto(EMPRESA, xPue, y0, xDer - xPue, hA, { sz: 17, bold: true });
    caja(xPue, y0 + hA, xDer - xPue, hB);
    texto(RFC_EMPRESA, xPue, y0 + hA, xDer - xPue, hB, { sz: 12, bold: true });
    // SEMANA ##
    const wNumSem = 20;
    caja(xDer, y0, xAnio - xDer - wNumSem, hA);
    texto("SEMANA", xDer, y0, xAnio - xDer - wNumSem, hA, { sz: 22, bold: true });
    caja(xAnio - wNumSem, y0, wNumSem, hA, [235, 235, 235]);
    texto(String(semana), xAnio - wNumSem, y0, wNumSem, hA, { sz: 24, bold: true });
    // fecha (sábado de la semana)
    caja(xDer, y0 + hA, xAnio - xDer, hB, AMARILLO);
    texto(fechaLargaMX(fechaDeHoja(lunes, generado)), xDer, y0 + hA, xAnio - xDer, hB, { sz: 10, bold: true });
    // año en vertical
    const hDig = (hA + hB + hC) / 4;
    [...anio].forEach((dg, k) => { caja(xAnio, y0 + k * hDig, wAnio, hDig, k % 2 ? [245, 245, 245] : null); texto(dg, xAnio, y0 + k * hDig, wAnio, hDig, { sz: 11, bold: true }); });
    // periodo
    caja(xPue, y0 + hA + hB, xDer - xPue, hC, VERDE);
    texto(`ASISTENCIAS DE LA SEMANA ${semana} : ${periodoTexto(lunes)}`, xPue, y0 + hA + hB, xDer - xPue, hC, { sz: 10, bold: true });
    caja(xDer, y0 + hA + hB, xAnio - xDer, hC, NARANJA);


    // encabezado de la tabla
    let y = y0 + hA + hB + hC + 1.5;
    doc.setFillColor(...NARANJA); doc.rect(M, y, ancho, 1.1, "F");
    y += 1.1;
    const hT = 8, hF = 4.4;
    const cab = (t, x, w, opt = {}) => { caja(x, y, w, hT + hF, opt.fondo || LILA); texto(t, x, y, w, hT + hF, { sz: 6.6, bold: true, lineas: 3, ...opt }); };
    cab("No.", xNo, wNo);
    cab("NUM NOM", xNum, wNum);
    cab("NOMBRE DEL TRABAJADOR", xNom, wNom, { sz: 7.5, lineas: 2 });
    cab("PUESTO", xPue, wPue, { sz: 7.5 });
    DIAS.forEach((d, i) => {
      caja(xDia(i), y, wDia, hT, [255, 255, 255]);
      texto(d, xDia(i), y, wDia, hT, { sz: 7.5, bold: true });
      caja(xDia(i), y + hT, wDia, hF, LILA);
      texto(String(fechas[i].getDate()), xDia(i), y + hT, wDia, hF, { sz: 7.5, bold: true });
      caja(xDia(i) + wDia, y, wTE, hT + hF, [255, 255, 255]);
      texto("T.E.", xDia(i) + wDia, y, wTE, hT + hF, { sz: 6.5, bold: true });
    });
    cab("TOTAL DÍAS", xTotD, wTot, { fondo: AZUL, sz: 6 });
    cab("TOTAL T. EXT.", xTotE, wTot, { fondo: AMARILLO_TOT, sz: 6 });
    return y + hT + hF;
  };

  const pie = (pag, total) => {
    doc.setFont("times", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text("Cada trabajador firma el día que asistió. T.E. = tiempo extra (horas). Domingo: descanso.", M, H - 5);
    doc.text(`Hoja ${pag} de ${total}`, W - M, H - 5, { align: "right" });
  };

  const filas = trabajadores.length ? trabajadores : [];
  const ALTO_UTIL = H - 10;
  // primero se calcula cuántos caben por hoja con el encabezado
  const yInicio = 7 + 12 + 6.5 + 6.5 + 1.5 + 1.1 + 8 + 4.4;
  const porHoja = Math.max(1, Math.floor((ALTO_UTIL - yInicio) / H_BLOQUE));
  const totalHojas = Math.max(1, Math.ceil(filas.length / porHoja));

  for (let h = 0; h < totalHojas; h++) {
    if (h > 0) doc.addPage();
    let y = encabezado();
    filas.slice(h * porHoja, (h + 1) * porHoja).forEach((t, k) => {
      const n = h * porHoja + k + 1;
      const ent = t.entrada || HORARIO_BASE.entrada, sal = t.salida || HORARIO_BASE.salida, salSab = t.salidaSabado || HORARIO_BASE.salidaSabado;
      const te = extraDelDia(ent, sal);
      // datos del trabajador (ocupan los dos renglones)
      caja(xNo, y, wNo, H_BLOQUE); texto(String(n), xNo, y, wNo, H_BLOQUE, { sz: 8 });
      caja(xNum, y, wNum, H_BLOQUE); texto(t.numNomina || "", xNum, y, wNum, H_BLOQUE, { sz: 8.5 });
      caja(xNom, y, wNom, H_BLOQUE); texto(String(t.nombre || "").toUpperCase(), xNom, y, wNom, H_BLOQUE, { sz: 7.8, lineas: 3 });
      caja(xPue, y, wPue, H_BLOQUE); texto(String(t.puesto || "").toUpperCase(), xPue, y, wPue, H_BLOQUE, { sz: 7, lineas: 4 });
      // renglón del horario y renglón de la firma
      for (let i = 0; i < 7; i++) {
        const dom = i === 6, sab = i === 5;
        caja(xDia(i), y, wDia, H_FILA_HORARIO, dom ? DURAZNO : null);
        texto(dom ? "DESCANSO" : `${ent} A ${sab ? salSab : sal}`, xDia(i), y, wDia, H_FILA_HORARIO, { sz: 6.6 });
        caja(xDia(i) + wDia, y, wTE, H_FILA_HORARIO);
        texto(String(dom || sab ? 0 : te), xDia(i) + wDia, y, wTE, H_FILA_HORARIO, { sz: 6.6 });
        caja(xDia(i), y + H_FILA_HORARIO, wDia, H_FILA_FIRMA, dom ? DURAZNO : null);
        if (dom) texto("DESCANSO", xDia(i), y + H_FILA_HORARIO, wDia, H_FILA_FIRMA, { sz: 8, color: ROJO_TX });
        caja(xDia(i) + wDia, y + H_FILA_HORARIO, wTE, H_FILA_FIRMA, dom ? DURAZNO : null);
      }
      caja(xTotD, y, wTot, H_BLOQUE, AZUL); texto("6", xTotD, y, wTot, H_BLOQUE, { sz: 10, bold: true });
      caja(xTotE, y, wTot, H_BLOQUE, AMARILLO_TOT); texto(String(te * 5), xTotE, y, wTot, H_BLOQUE, { sz: 10, bold: true });
      y += H_BLOQUE;
    });
    pie(h + 1, totalHojas);
  }

  const archivo = (nombreArchivo || nombreArchivoHoja(semana, lunes)) + ".pdf";
  if (descargar) doc.save(archivo);
  return doc.output("datauristring").split(",")[1];
}

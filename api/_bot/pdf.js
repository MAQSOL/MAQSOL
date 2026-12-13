// PDF del Reporte de Operación hecho en el servidor (para mandarlo por WhatsApp).
// Es el mismo formato de la hoja del portal (src/utils/reporteOperacion.js): barras negras,
// OBRA ancha, firmas alineadas y todo en UNA sola hoja carta (si no cabe, se reduce).
import { jsPDF } from "jspdf";
import { LOGO_MAQSOL_TRANSPARENTE, LOGO_MAQSOL_TRANSPARENTE_RELACION } from "../../src/utils/logoMaqsolTransparente.js";

const ROJO = [143, 29, 44];
const GRIS = [242, 242, 242];
const EMPRESA = "MAQUINARIA SOPORTE Y LOGÍSTICA SA DE CV";
const CAUSAS_FUERA = { falla: "Falla mecánica", internos: "Problemas internos", admon: "Problemas admón." };
const LEYENDA = "Bajo protesta de decir la verdad, manifestamos que los trabajos realizados conforme al contrato establecido u orden de compra y no teniendo nada que reclamar, nos comprometemos a pagar el importe convenido a Maquinaria Soporte y Logística SA de CV por los trabajos que se reciben de conformidad y apegados a dicho contrato u orden de compra.";

const horas = (h) => (h ? h + " h" : "");
const fechaCorta = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "");
const tipoImagen = (dataUrl) => (/^data:image\/png/.test(dataUrl) ? "PNG" : "JPEG");

// nombre de archivo sin acentos ni signos raros
export const nombrePdf = (r) =>
  (`Reporte de operacion ${r.folio || ""} ${r.operador || ""}`.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w .-]/g, "") || "Reporte de operacion") + ".pdf";

function dibujar(doc, r, archivos, k) {
  const PW = doc.internal.pageSize.getWidth(), M = 28 * k + 6, W = PW - 2 * M;
  const fs = (n) => doc.setFontSize(n * k);
  let y = M;

  // ---- encabezado ----
  const logoAlto = 46 * k, logoAncho = logoAlto * LOGO_MAQSOL_TRANSPARENTE_RELACION;
  doc.addImage(LOGO_MAQSOL_TRANSPARENTE, "PNG", PW - M - logoAncho, y, logoAncho, logoAlto);
  doc.setTextColor(17); doc.setFont("helvetica", "bold"); fs(17);
  doc.text("REPORTE DE OPERACIÓN", M, y + 16 * k);
  doc.setFont("helvetica", "normal"); fs(8.5); doc.setTextColor(85);
  doc.text(EMPRESA, M, y + 29 * k);
  doc.text("Tels. 998 214 2209 · 998 215 7262", M, y + 40 * k);
  if (r.folio) {
    const xf = PW - M - logoAncho - 16 * k;
    fs(7.5); doc.setTextColor(136); doc.text("FOLIO", xf, y + 14 * k, { align: "right" });
    doc.setFont("helvetica", "bold"); fs(20); doc.setTextColor(...ROJO); doc.text(String(r.folio), xf, y + 34 * k, { align: "right" });
    doc.setDrawColor(221); doc.setLineWidth(0.6); doc.line(xf + 8 * k, y + 4 * k, xf + 8 * k, y + 42 * k);
  }
  y += logoAlto + 6 * k;
  doc.setDrawColor(...ROJO); doc.setLineWidth(2.2 * k); doc.line(M, y, PW - M, y);
  y += 8 * k;

  // ---- tabla: 6 columnas (etiqueta / valor ×3) ----
  const anchos = [0.15, 0.183, 0.15, 0.183, 0.15, 0.184].map((p) => p * W);
  const xCol = anchos.reduce((a, w, i) => (a.push((a[i - 1] ?? M) + (i ? anchos[i - 1] : 0)), a), []);
  const pad = 4 * k, lh = 10.5 * k;
  doc.setLineWidth(0.6); doc.setDrawColor(68);

  // celdas: [[etiqueta, valor, columnasDelValor], ...] → un renglón
  const renglon = (celdas, minAlto = 0) => {
    let col = 0;
    const piezas = celdas.map(([etq, val, span = 1]) => {
      const p = { x: xCol[col], we: anchos[col], xv: xCol[col + 1], wv: anchos.slice(col + 1, col + 1 + span).reduce((a, b) => a + b, 0), etq, val: String(val ?? "") };
      col += 1 + span;
      doc.setFont("helvetica", "bold"); fs(6.8); p.le = doc.splitTextToSize(etq, p.we - 2 * pad);
      doc.setFont("courier", "normal"); fs(8.6); p.lv = doc.splitTextToSize(p.val || " ", p.wv - 2 * pad);
      return p;
    });
    const alto = Math.max(minAlto, ...piezas.map((p) => Math.max(p.le.length * 8.5 * k, p.lv.length * lh) + 2 * pad));
    for (const p of piezas) {
      doc.setFillColor(...GRIS); doc.rect(p.x, y, p.we, alto, "FD");
      doc.rect(p.xv, y, p.wv, alto, "S");
      doc.setTextColor(17); doc.setFont("helvetica", "bold"); fs(6.8); doc.text(p.le, p.x + pad, y + pad + 6 * k, { lineHeightFactor: 1.15 });
      doc.setTextColor(34); doc.setFont("courier", "normal"); fs(8.6); doc.text(p.lv, p.xv + pad, y + pad + 7 * k, { lineHeightFactor: 1.15 });
    }
    y += alto;
  };
  const textoLargo = (val, minAlto = 30 * k) => {
    doc.setFont("courier", "normal"); fs(8.6);
    const l = doc.splitTextToSize(String(val || " "), W - 2 * pad);
    const alto = Math.max(minAlto, l.length * lh + 2 * pad);
    doc.rect(M, y, W, alto, "S"); doc.setTextColor(34); doc.text(l, M + pad, y + pad + 7 * k, { lineHeightFactor: 1.15 });
    y += alto;
  };
  const barra = (t) => {
    const alto = 15 * k;
    doc.setFillColor(17); doc.rect(M, y, W, alto, "FD");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); fs(8.5); doc.text(t, M + W / 2, y + alto / 2 + 3 * k, { align: "center" });
    y += alto;
  };

  renglon([["CLIENTE", r.cliente], ["OBRA", r.obra, 3]]);
  renglon([["CONTACTO", r.contacto, 3], ["FECHA", r.fecha]]);
  renglon([["UBICACIÓN DE LA OBRA", r.ubicacion, 5]]);
  barra("DATOS DE LA MÁQUINA Y EL EQUIPO ARRENDADO");
  renglon([["EQUIPO", r.equipoTipo], ["MARCA", r.marca], ["MODELO", r.modelo]]);
  renglon([["SERIE", r.serie], ["NOMBRE DEL OPERADOR", r.operador, 3]]);
  barra("JORNADA DE TRABAJO");
  renglon([["HORA DE INICIO DE LOS TRABAJOS", r.inicioTrabajos], ["HORA DE COMIDA", r.comidaInicio ? `${r.comidaInicio} a ${r.comidaFin}` : "Sin comida"], ["HORA FINAL DE LA JORNADA", r.finJornada]]);
  renglon([["TOTAL HORAS TRABAJADAS", horas(r.horasTrabajadas)], ["TOTAL HORAS FUERA DE SERVICIO", r.fueraServicio ? horas(r.horasFuera) : "0 h"],
    ["CAUSA", r.fueraServicio ? (CAUSAS_FUERA[r.causaFuera] || "") + (r.motivoFuera ? " · " + r.motivoFuera : "") : "—"]]);
  barra("CARGA DE COMBUSTIBLE EN OBRA");
  renglon([["COMBUSTIBLE SUMINISTRADO (LTS)", r.diesel ? `${r.litros} L · ${fechaCorta(r.fechaDiesel)}` : "Sin carga"], ["HORA DE LA CARGA", r.horaDiesel], ["HORÓMETRO A LA HORA DE LA CARGA", r.horometroDiesel]]);
  if (r.diesel) renglon([["LO CARGÓ", r.cargoDiesel, 5]]);
  barra("SERVICIO MECÁNICO EN CAMPO");
  renglon([["FALLA REPORTADA", r.servicioMecanico ? r.fallaReportada : "Sin servicio", 5]]);
  renglon([["SOLUCIÓN ADAPTADA", r.servicioMecanico ? r.solucion : "—", 5]]);
  if (r.servicioMecanico) renglon([["LO HIZO", r.realizoServicio, 5]]);
  barra("REFACCIONES Y MATERIALES UTILIZADOS");
  textoLargo(r.refacciones);
  renglon([["HORÓMETRO INICIAL", r.horometroInicial], ["HORÓMETRO FINAL", r.horometroFinal], ["TIEMPO EXTRA TRABAJADO", horas(r.tiempoExtra)]]);
  barra("TRABAJOS REALIZADOS");
  textoLargo(r.trabajos);
  barra("OBSERVACIONES");
  textoLargo(r.observaciones);

  // ---- fotos del horómetro ----
  const fotos = ["fotoHoroInicial", "fotoHoroFinal"].filter((t) => archivos[t]);
  if (fotos.length) {
    y += 6 * k;
    const gap = 8 * k, ancho = (W - gap) / 2, alto = 118 * k;
    fotos.forEach((t, i) => {
      const x = M + i * (ancho + gap);
      doc.setDrawColor(68); doc.rect(x, y, ancho, alto, "S");
      try {
        const p = doc.getImageProperties(archivos[t]);
        const esc = Math.min((ancho - 6) / p.width, (alto - 18 * k) / p.height);
        const w = p.width * esc, h = p.height * esc;
        doc.addImage(archivos[t], tipoImagen(archivos[t]), x + (ancho - w) / 2, y + 3, w, h);
      } catch { /* foto dañada: se deja el recuadro */ }
      doc.setTextColor(34); doc.setFont("helvetica", "bold"); fs(7.5);
      doc.text(t === "fotoHoroInicial" ? `Horómetro inicial ${r.horometroInicial || ""}` : `Horómetro final ${r.horometroFinal || ""}`, x + ancho / 2, y + alto - 5 * k, { align: "center" });
    });
    y += alto;
  }

  // ---- leyenda y firmas ----
  y += 8 * k;
  doc.setTextColor(34); doc.setFont("helvetica", "normal"); fs(6.6);
  const ley = doc.splitTextToSize(LEYENDA, W - 60 * k);
  doc.text(ley, PW / 2, y + 6 * k, { align: "center", lineHeightFactor: 1.3 });
  y += ley.length * 8.6 * k + 6 * k;

  const firmas = [["firmaOperador", r.operador, "NOMBRE Y FIRMA DEL OPERADOR · MAQSOL"], ["firmaSupervisor", r.encargado, "NOMBRE Y FIRMA DEL SUPERVISOR DE OBRA"], ["firmaCliente", r.nombreCliente, "NOMBRE Y FIRMA DEL CLIENTE O DE SU REPRESENTANTE"]];
  const wf = W / 3, hf = 86 * k, caja = 46 * k;
  doc.setDrawColor(68);
  firmas.forEach(([tipo, nombre, etq], i) => {
    const x = M + i * wf;
    doc.rect(x, y, wf, hf, "S");
    if (archivos[tipo]) {
      try {
        const p = doc.getImageProperties(archivos[tipo]);
        const esc = Math.min((wf - 16) / p.width, (caja - 6) / p.height);
        doc.addImage(archivos[tipo], tipoImagen(archivos[tipo]), x + (wf - p.width * esc) / 2, y + 4 + (caja - 6 - p.height * esc) / 2, p.width * esc, p.height * esc);
      } catch { /* sin firma */ }
    }
    const yl = y + caja + 4 * k; // la línea queda a la misma altura en las tres
    doc.setDrawColor(153); doc.line(x + 8, yl, x + wf - 8, yl); doc.setDrawColor(68);
    doc.setTextColor(17); doc.setFont("helvetica", "bold"); fs(8.2); doc.text(String(nombre || ""), x + wf / 2, yl + 10 * k, { align: "center" });
    doc.setTextColor(85); doc.setFont("helvetica", "normal"); fs(6.4);
    doc.text(doc.splitTextToSize(etq, wf - 16), x + wf / 2, yl + 20 * k, { align: "center", lineHeightFactor: 1.25 });
  });
  y += hf;
  return y + M;
}

// → { nombre, bytes (Uint8Array) }
export function pdfReporteOperacion(r, archivos = {}) {
  const hacer = (k) => { const doc = new jsPDF({ unit: "pt", format: "letter", compress: true }); const alto = dibujar(doc, r, archivos, k); return { doc, alto }; };
  const H = new jsPDF({ unit: "pt", format: "letter" }).internal.pageSize.getHeight();
  let { doc, alto } = hacer(1);
  // si no cabe en una hoja, se reduce (hasta dos intentos) para que quede en una sola
  for (let i = 0, k = 1; alto > H && i < 3; i++) { k = k * (H / alto) * 0.995; ({ doc, alto } = hacer(k)); }
  return { nombre: nombrePdf(r), bytes: new Uint8Array(doc.output("arraybuffer")) };
}

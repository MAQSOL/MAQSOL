// Reporte de Operación del operador (el mismo formato de la hoja en papel):
// texto para WhatsApp y formato para imprimir / guardar en PDF.
import { abrirDocPDF, encabezadoDoc, esc, EMPRESA, cssDoc, htmlAPdfBlob } from "./pdfFormato";

export const CAUSAS_FUERA = { falla: "Falla mecánica", internos: "Problemas internos", admon: "Problemas admón." };

const fechaCorta = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const horas = (h) => (h ? h + " h" : "");

// Resumen para mandarlo por WhatsApp
export function textoWhatsAppReporte(r) {
  const l = [];
  l.push(`*REPORTE DE OPERACIÓN ${r.folio || ""}*`.trim());
  l.push(`${r.fecha || ""} · ${r.operador || ""}`);
  l.push(`Equipo: ${r.equipo || ""}`);
  if (r.cliente || r.obra) l.push(`Cliente: ${r.cliente || "—"} · Obra: ${r.obra || "—"}`);
  l.push("");
  l.push(`*Jornada:* ${r.inicioTrabajos || "—"} a ${r.finJornada || "—"}` + (r.comidaInicio ? ` · comida ${r.comidaInicio}-${r.comidaFin}` : " · sin comida"));
  l.push(`Horas trabajadas: ${horas(r.horasTrabajadas) || "—"}` + (r.tiempoExtra ? ` · extra ${horas(r.tiempoExtra)}` : ""));
  if (r.fueraServicio) l.push(`*Fuera de servicio:* ${horas(r.horasFuera)}${r.causaFuera ? " · " + CAUSAS_FUERA[r.causaFuera] : ""}${r.motivoFuera ? " · " + r.motivoFuera : ""}`);
  l.push(`Horómetro: ${r.horometroInicial || "—"} → ${r.horometroFinal || "—"}`);
  if (r.diesel) l.push(`*Diésel:* ${r.litros} L · ${fechaCorta(r.fechaDiesel)}${r.horaDiesel ? " " + r.horaDiesel : ""}${r.horometroDiesel ? " · horómetro " + r.horometroDiesel : ""} · cargó ${r.cargoDiesel}`);
  if (r.servicioMecanico) l.push(`*Servicio mecánico:* ${r.fallaReportada || "—"} → ${r.solucion || "—"}${r.realizoServicio ? " · lo hizo " + r.realizoServicio : ""}`);
  if (r.refacciones) l.push(`Refacciones: ${r.refacciones}`);
  if (r.trabajos) l.push(`Trabajos: ${r.trabajos}`);
  if (r.observaciones) l.push(`Observaciones: ${r.observaciones}`);
  if (r.encargado) l.push(`Supervisor de obra: ${r.encargado}`);
  return l.join("\n");
}

// Hoja "Reporte de Operación" (con fotos del horómetro y firmas si las hay)
function hojaReporte(r, archivos = {}) {
  const v = (x) => esc(x || "");
  const celda = (etq, valor, span = 1) => `<td class="e">${etq}</td><td colspan="${span}">${valor || "&nbsp;"}</td>`;
  const barra = (t) => `<tr><th colspan="6" class="barra">${t}</th></tr>`;
  const img = (k, alt) => (archivos[k] ? `<img src="${archivos[k]}" alt="${alt}">` : "");
  const firma = (k, nombre, etq) => `<td class="firma"><div class="caja">${img(k, etq)}</div><div class="nom">${v(nombre)}</div><div class="etq">${etq}</div></td>`;
  const fotos = ["fotoHoroInicial", "fotoHoroFinal"].filter((k) => archivos[k]);

  const cuerpo = `
    ${encabezadoDoc("REPORTE DE OPERACIÓN", [EMPRESA, "Tels. 998 214 2209 · 998 215 7262"], { folio: r.folio || "" })}
    <table class="f">
      <tr>${celda("CLIENTE", v(r.cliente))}${celda("OBRA", v(r.obra), 3)}</tr>
      <tr>${celda("CONTACTO", v(r.contacto), 3)}${celda("FECHA", v(r.fecha))}</tr>
      <tr>${celda("UBICACIÓN DE LA OBRA", v(r.ubicacion), 5)}</tr>
      ${barra("DATOS DE LA MÁQUINA Y EL EQUIPO ARRENDADO")}
      <tr>${celda("EQUIPO", v(r.equipoTipo))}${celda("MARCA", v(r.marca))}${celda("MODELO", v(r.modelo))}</tr>
      <tr>${celda("SERIE", v(r.serie))}${celda("NOMBRE DEL OPERADOR", v(r.operador), 3)}</tr>
      ${barra("JORNADA DE TRABAJO")}
      <tr>${celda("HORA DE INICIO DE LOS TRABAJOS", v(r.inicioTrabajos))}${celda("HORA DE COMIDA", r.comidaInicio ? v(r.comidaInicio + " a " + r.comidaFin) : "Sin comida")}${celda("HORA FINAL DE LA JORNADA", v(r.finJornada))}</tr>
      <tr>${celda("TOTAL HORAS TRABAJADAS", v(horas(r.horasTrabajadas)))}${celda("TOTAL HORAS FUERA DE SERVICIO", r.fueraServicio ? v(horas(r.horasFuera)) : "0 h")}${celda("CAUSA", r.fueraServicio ? v((CAUSAS_FUERA[r.causaFuera] || "") + (r.motivoFuera ? " · " + r.motivoFuera : "")) : "—")}</tr>
      ${barra("CARGA DE COMBUSTIBLE EN OBRA")}
      <tr>${celda("COMBUSTIBLE SUMINISTRADO (LTS)", r.diesel ? v(r.litros + " L · " + fechaCorta(r.fechaDiesel)) : "Sin carga")}${celda("HORA DE LA CARGA", v(r.horaDiesel))}${celda("HORÓMETRO A LA HORA DE LA CARGA", v(r.horometroDiesel))}</tr>
      ${r.diesel ? `<tr>${celda("LO CARGÓ", v(r.cargoDiesel), 5)}</tr>` : ""}
      ${barra("SERVICIO MECÁNICO EN CAMPO")}
      <tr>${celda("FALLA REPORTADA", r.servicioMecanico ? v(r.fallaReportada) : "Sin servicio", 5)}</tr>
      <tr>${celda("SOLUCIÓN ADAPTADA", r.servicioMecanico ? v(r.solucion) : "—", 5)}</tr>
      ${r.servicioMecanico ? `<tr>${celda("LO HIZO", v(r.realizoServicio), 5)}</tr>` : ""}
      ${barra("REFACCIONES Y MATERIALES UTILIZADOS")}
      <tr><td colspan="6" class="alto">${v(r.refacciones)}</td></tr>
      <tr>${celda("HORÓMETRO INICIAL", v(r.horometroInicial))}${celda("HORÓMETRO FINAL", v(r.horometroFinal))}${celda("TIEMPO EXTRA TRABAJADO", v(horas(r.tiempoExtra)))}</tr>
      ${barra("TRABAJOS REALIZADOS")}
      <tr><td colspan="6" class="alto">${v(r.trabajos)}</td></tr>
      ${barra("OBSERVACIONES")}
      <tr><td colspan="6" class="alto">${v(r.observaciones)}</td></tr>
    </table>
    ${fotos.length ? `<div class="fotos">${fotos.map((k) => `<figure>${img(k, "Horómetro")}<figcaption>${k === "fotoHoroInicial" ? "Horómetro inicial " + v(r.horometroInicial) : "Horómetro final " + v(r.horometroFinal)}</figcaption></figure>`).join("")}</div>` : ""}
    <p class="leyenda">Bajo protesta de decir la verdad, manifestamos que los trabajos realizados conforme al contrato establecido u orden de compra y no teniendo nada que reclamar, nos comprometemos a pagar el importe convenido a Maquinaria Soporte y Logística SA de CV por los trabajos que se reciben de conformidad y apegados a dicho contrato u orden de compra.</p>
    <table class="firmas"><tr>
      ${firma("firmaOperador", r.operador, "Nombre y firma del operador · MAQSOL")}
      ${firma("firmaSupervisor", r.encargado, "Nombre y firma del supervisor de obra")}
      ${firma("firmaCliente", r.nombreCliente, "Nombre y firma del cliente o de su representante")}
    </tr></table>
    <script>
      // al imprimir, si no cabe en una hoja carta (8 mm de margen), se reduce para que salga en una sola
      window.addEventListener("beforeprint", function () {
        document.body.style.zoom = "";
        var disponible = (11 * 96) - (16 / 25.4 * 96) - 4, alto = document.body.scrollHeight;
        if (alto > disponible) document.body.style.zoom = String(disponible / alto);
      });
      window.addEventListener("afterprint", function () { document.body.style.zoom = ""; });
    </script>`;

  const css = `
    @page{size:letter portrait;margin:8mm}
    body{padding:8mm 10mm!important}
    @media print{body{padding:0!important}}
    table.f{width:100%;border-collapse:collapse;font-size:10px;margin-top:4px}
    table.f td,table.f th{border:1px solid #444;padding:3px 6px;vertical-align:top}
    table.f td.e{background:#f2f2f2;font-weight:700;font-size:9px;letter-spacing:.3px;width:15%}
    table.f th.barra{background:#111;color:#fff;font-weight:800;font-size:11px;letter-spacing:.6px;padding:5px 4px;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    table.f td.alto{height:30px;white-space:pre-wrap}
    .fotos{display:flex;gap:10px;margin-top:6px}
    .fotos figure{margin:0;flex:1;border:1px solid #444;padding:3px;text-align:center}
    .fotos img{max-width:100%;max-height:120px;object-fit:contain}
    .fotos figcaption{font-size:9px;font-weight:700;margin-top:2px}
    .leyenda{font-size:8px;text-align:center;margin:6px 30px;line-height:1.35}
    table.firmas{width:100%;border-collapse:collapse}
    table.firmas td{border:1px solid #444;width:33.3%;text-align:center;vertical-align:top;padding:6px}
    .firma .caja{height:56px;display:flex;align-items:center;justify-content:center}
    .firma .caja img{max-height:52px;max-width:100%}
    .firma .nom{font-size:10.5px;font-weight:700;border-top:1px solid #999;padding-top:3px;min-height:14px}
    .firma .etq{font-size:8.5px;color:#555;letter-spacing:.3px;text-transform:uppercase;line-height:1.3;min-height:22px}`;

  return { nombre: `Reporte de operación ${r.folio || ""} ${r.operador || ""}`.trim(), cuerpo, css };
}

// abrir para imprimir / guardar como PDF desde el navegador
export function imprimirReporteOperacion(r, archivos = {}) {
  abrirDocPDF(hojaReporte(r, archivos));
}

// el PDF ya hecho (archivo), sin abrir nada
export async function reporteOperacionPdf(r, archivos = {}) {
  const { nombre, cuerpo, css } = hojaReporte(r, archivos);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(nombre)}</title><style>${cssDoc({ extra: css })}</style></head><body>${cuerpo}</body></html>`;
  const blob = await htmlAPdfBlob(html, { unaHoja: true });
  const archivo = (`Reporte de operacion ${r.folio || ""} ${r.operador || ""}`.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .-]/g, "") || "Reporte de operacion") + ".pdf";
  return new File([blob], archivo, { type: "application/pdf" });
}

export function descargarArchivo(archivo) {
  const url = URL.createObjectURL(archivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Mandar el PDF por WhatsApp: en el celular abre "Compartir" con el PDF adjunto (se escoge WhatsApp
// y el contacto). Si el navegador no puede compartir archivos, lo descarga y abre WhatsApp con un aviso.
// Devuelve "compartido" | "cancelado" | "descargado".
export async function compartirReporteOperacionPdf(r, archivos, { enlaceWhatsApp } = {}) {
  const pdf = await reporteOperacionPdf(r, archivos);
  if (navigator.canShare?.({ files: [pdf] })) {
    try {
      await navigator.share({ files: [pdf], title: `Reporte de operación ${r.folio || ""}`, text: `Reporte de operación ${r.folio || ""} · ${r.operador || ""} · ${r.fecha || ""}` });
      return "compartido";
    } catch (e) {
      if (e?.name === "AbortError") return "cancelado";
    }
  }
  descargarArchivo(pdf);
  if (enlaceWhatsApp) window.open(enlaceWhatsApp, "_blank", "noopener");
  return "descargado";
}

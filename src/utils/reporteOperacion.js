// Reporte de Operación del operador (el mismo formato de la hoja en papel):
// texto para WhatsApp y formato para imprimir / guardar en PDF.
import { abrirDocPDF, encabezadoDoc, pieDoc, esc, EMPRESA } from "./pdfFormato";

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
  if (r.servicioMecanico) l.push(`*Servicio mecánico:* ${r.fallaReportada || "—"} → ${r.solucion || "—"}`);
  if (r.refacciones) l.push(`Refacciones: ${r.refacciones}`);
  if (r.trabajos) l.push(`Trabajos: ${r.trabajos}`);
  if (r.observaciones) l.push(`Observaciones: ${r.observaciones}`);
  if (r.encargado) l.push(`Supervisor de obra: ${r.encargado}`);
  return l.join("\n");
}

// Hoja "Reporte de Operación" para imprimir (con fotos del horómetro y firmas si las hay)
export function imprimirReporteOperacion(r, archivos = {}) {
  const v = (x) => esc(x || "");
  const celda = (etq, valor, span = 1) => `<td class="e">${etq}</td><td colspan="${span}">${valor || "&nbsp;"}</td>`;
  const barra = (t) => `<tr><th colspan="6" class="barra">${t}</th></tr>`;
  const img = (k, alt) => (archivos[k] ? `<img src="${archivos[k]}" alt="${alt}">` : "");
  const firma = (k, nombre, etq) => `<td class="firma"><div class="caja">${img(k, etq)}</div><div class="nom">${v(nombre)}</div><div class="etq">${etq}</div></td>`;
  const fotos = ["fotoHoroInicial", "fotoHoroFinal"].filter((k) => archivos[k]);

  const cuerpo = `
    ${encabezadoDoc("REPORTE DE OPERACIÓN", [EMPRESA, "Tels. 998 214 2209 · 998 215 7262"], { folio: r.folio || "" })}
    <table class="f">
      <tr>${celda("CLIENTE", v(r.cliente), 3)}${celda("OBRA", v(r.obra))}</tr>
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
    ${pieDoc("Reporte de operación " + (r.folio || "") + " · lo llenó el operador desde el QR del equipo a las " + (r.guardadoEn || ""))}`;

  const css = `
    table.f{width:100%;border-collapse:collapse;font-size:10.5px;margin-top:6px}
    table.f td,table.f th{border:1px solid #444;padding:5px 7px;vertical-align:top}
    table.f td.e{background:#f2f2f2;font-weight:700;font-size:9px;letter-spacing:.3px;width:15%}
    table.f th.barra{background:#bdbdbd;font-size:11px;letter-spacing:.6px;padding:4px;text-align:center}
    table.f td.alto{height:44px;white-space:pre-wrap}
    .fotos{display:flex;gap:12px;margin-top:10px}
    .fotos figure{margin:0;flex:1;border:1px solid #444;padding:4px;text-align:center}
    .fotos img{max-width:100%;max-height:200px;object-fit:contain}
    .fotos figcaption{font-size:9.5px;font-weight:700;margin-top:3px}
    .leyenda{font-size:8.5px;text-align:center;margin:10px 40px;line-height:1.4}
    table.firmas{width:100%;border-collapse:collapse}
    table.firmas td{border:1px solid #444;width:33.3%;text-align:center;vertical-align:bottom;padding:6px}
    .firma .caja{height:70px;display:flex;align-items:center;justify-content:center}
    .firma .caja img{max-height:66px;max-width:100%}
    .firma .nom{font-size:10.5px;font-weight:700;border-top:1px solid #999;padding-top:3px;min-height:14px}
    .firma .etq{font-size:8.5px;color:#555;letter-spacing:.3px;text-transform:uppercase}`;

  abrirDocPDF({ nombre: `Reporte de operación ${r.folio || ""} ${r.operador || ""}`.trim(), cuerpo, css });
}

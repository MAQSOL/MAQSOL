// Ayudas del portal INDECO: QR de cada pieza, fichas para imprimir y fotos.
import QRCode from "qrcode";
import logoIndeco from "../../assets/indeco-logo.png";
import { urlBase, nuevoToken } from "../../utils/qrEquipo";
import { imprimirEnLaPagina } from "../../utils/pdfFormato";

export const MAX_FOTOS = 6;
export const urlPieza = (token) => `${urlBase()}/i/${token}`;
export { nuevoToken };

export const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const fechaCorta = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
export const nuevoId = (pre) => `${pre}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const numero = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

// la última salida y la última entrada de una pieza (para las columnas de la tabla)
export function ultimos(art) {
  const movs = [...(art.movimientos || [])].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.en || "").localeCompare(a.en || ""));
  return { salida: movs.find((m) => m.tipo === "salida"), entrada: movs.find((m) => m.tipo === "entrada"), movs };
}

// foto del celular → JPEG ligero (fondo blanco: las PNG transparentes no salen negras)
export async function fotoLigera(archivo, ladoMax = 1400) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("No se pudo leer la foto.")); i.src = url; });
    let lado = ladoMax;
    for (let intento = 0; intento < 5; intento++) {
      const e = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const dato = c.toDataURL("image/jpeg", 0.72);
      if (dato.length <= 450000) return dato;
      lado = Math.round(lado * 0.75);
    }
    throw new Error("La foto es muy pesada.");
  } finally { URL.revokeObjectURL(url); }
}

// foto chiquita (para la lista), a partir de una foto ya comprimida
export async function miniatura(dataUrl, lado = 160) {
  if (!dataUrl) return "";
  const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = dataUrl; });
  const e = lado / Math.max(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * Math.min(1, e)); c.height = Math.round(img.height * Math.min(1, e));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// QR como dibujo (SVG) al instante, sin esperar nada: se imprime nítido a cualquier tamaño
export function qrSvg(texto) {
  const { size: n, data } = QRCode.create(texto, { errorCorrectionLevel: "M" }).modules;
  let trazo = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!data[y * n + x]) continue;
      let largo = 1;
      while (x + largo < n && data[y * n + x + largo]) largo++;
      trazo += `M${x + 1} ${y + 1}h${largo}v1h-${largo}z`;
      x += largo - 1;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${trazo}" fill="#111"/></svg>`;
}

// Fichas para pegar en la pieza: QR, N. de parte y Uso en. Hoja carta acostada, 3 por renglón, con línea para recortar.
// Todo se arma antes de abrir la ventana (sin esperas), así la ventana nunca se queda en "Preparando…".
export function imprimirFichas(articulos) {
  // dirección completa del logo: la ventana de las fichas es nueva y no sabe de dónde viene la página
  const logo = new URL(logoIndeco, window.location.href).href;
  let fichas;
  try {
    fichas = articulos.map((a) => `
    <div class="ficha">
      ${qrSvg(urlPieza(a.qrToken))}
      <div class="txt">
        <small class="parte">N. DE PARTE</small><b>${esc(a.numParte || "—").replace(/([/-])/g, "$1<wbr>")}</b>
        <small>USO EN</small><span>${esc(a.usoEn || "—")}</span>
      </div>
      <img class="logo" src="${logo}" alt="INDECO">
    </div>`).join("");
  } catch (e) {
    alert("No se pudieron preparar las fichas. Recarga la página (Ctrl + R) e intenta de nuevo.\n\n" + (e?.message || e));
    return;
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Fichas INDECO</title><style>
    @page { size: letter landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, "Segoe UI", Arial, sans-serif; color: #111; }
    .hoja { display: grid; grid-template-columns: repeat(3, 80mm); gap: 3mm; justify-content: center; }
    .ficha { position: relative; width: 80mm; height: 40mm; border: 0.3mm dashed #bbb; border-left: 2.75mm solid #f9b800; display: flex; align-items: center; gap: 3mm; padding: 2.5mm 3mm; break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .ficha svg { width: 31mm; height: 31mm; flex: none; display: block; }
    /* el texto empieza siempre a la misma altura: los números quedan en la misma línea en todas las fichas */
    .txt { min-width: 0; flex: 1; align-self: stretch; display: flex; flex-direction: column; padding-top: 2.5mm; margin-bottom: 5.5mm; overflow: hidden; }
    .logo { position: absolute; right: 3mm; bottom: 2.2mm; height: 4.6mm; width: auto; }
    .txt > * { flex: none; }
    small { font-size: 6.9pt; font-weight: 700; color: #777; letter-spacing: .08em; }
    small.parte { font-size: 9.4pt; color: #444; }
    b { font-size: 25pt; line-height: 1.05; margin: .5mm 0 2mm; white-space: nowrap; letter-spacing: -.01em; }
    b.largo { white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    span { font-size: 10.6pt; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .aviso { text-align: center; font-size: 11px; color: #888; margin: 0 0 4mm; }
    @media print { .aviso { display: none; } }
  </style></head><body>
    <p class="aviso">${articulos.length} ficha${articulos.length === 1 ? "" : "s"} · recorta por la línea punteada y pégala en la pieza</p>
    <div class="hoja">${fichas}</div>
    <script>
      // el N. de parte del mismo tamaño en todas las fichas y en un solo renglón: el tamaño más grande
      // (de 25 pt a 15 pt) en el que caben todos. El que es demasiado largo para un renglón no hace chicos
      // a los demás: va del mismo tamaño partido hasta en 3 renglones (y solo si ni así cabe, se achica él).
      function ajustar() {
        const bs = [...document.querySelectorAll(".txt b")];
        const noCabe = (b) => b.scrollWidth > b.clientWidth;
        const maximo = (b) => { for (let t = 25; t >= 15; t -= 0.5) { b.style.fontSize = t + "pt"; if (!noCabe(b)) return t; } return 0; };
        const tams = bs.map(maximo);
        const t = Math.min(25, ...tams.filter(Boolean));
        bs.forEach((b, i) => {
          b.style.fontSize = t + "pt";
          if (tams[i]) return;
          b.classList.add("largo");
          const txt = b.parentElement;
          let s = t;
          // cortado = no le alcanzaron los 3 renglones (unos pixeles de más son solo el borde de las letras)
          const cortado = () => b.scrollHeight - b.clientHeight > b.clientHeight / 6 || txt.scrollHeight > txt.clientHeight + 1;
          while (s > 9 && cortado()) { s -= 0.5; b.style.fontSize = s + "pt"; }
        });
      }
      window.onload = () => { ajustar(); setTimeout(() => window.print(), 300); };
    </script>
  </body></html>`;
  const v = window.open("", "_blank");
  // Chrome bloqueó la pestaña nueva (ventanas emergentes): se imprimen aquí mismo
  if (!v) { imprimirEnLaPagina(html); return; }
  v.document.open();
  v.document.write(html);
  v.document.close();
}

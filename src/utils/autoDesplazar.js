// Al poner el cursor sobre algo que se ve cortado dentro de una tabla (o cualquier caja con
// desplazamiento horizontal), la caja se recorre sola lo justo para verlo completo.
// Se instala una sola vez para todo el sistema.

const MARGEN = 16;
const ESPERA = 90; // ms: evita que se mueva mientras sólo se pasa el cursor de largo

function contenedorHorizontal(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth <= n.clientWidth + 2) continue;
    const ox = getComputedStyle(n).overflowX;
    if (ox === "auto" || ox === "scroll") return n;
  }
  return null;
}

function revisar(el) {
  if (!el.isConnected || el.closest(".sidebar")) return;
  const caja = contenedorHorizontal(el);
  if (!caja) return;
  const r = el.getBoundingClientRect();
  const c = caja.getBoundingClientRect();
  if (r.width > c.width - MARGEN * 2) return; // más ancho que la caja: no hay forma de verlo completo
  let mover = 0;
  if (r.right > c.right - 2) mover = r.right - c.right + MARGEN;
  else if (r.left < c.left + 2) mover = r.left - c.left - MARGEN;
  if (mover) caja.scrollBy({ left: mover, behavior: "smooth" });
}

let instalado = false;
export function instalarAutoDesplazar() {
  if (instalado || typeof document === "undefined") return;
  instalado = true;
  let espera = null;
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType && e.pointerType !== "mouse") return;
    const el = e.target.closest?.("button, a, input, select, textarea, [role='button'], td > span, td > div, td, th");
    if (!el) return;
    clearTimeout(espera);
    espera = setTimeout(() => revisar(el), ESPERA);
  }, { passive: true });
  document.addEventListener("pointerout", (e) => {
    if (!e.relatedTarget) clearTimeout(espera);
  }, { passive: true });
}

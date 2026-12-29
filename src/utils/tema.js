// Tema de la pantalla (Clásico o Minimalista). Se guarda en este navegador y se pone
// como <html data-tema="..."> antes de dibujar la app, para que no parpadee.
// Los estilos del Minimalista están en src/styles/temaMinimal.css.
const CLAVE = "maqsol_tema";
export const TEMAS = [
  { id: "clasico", nombre: "Clásico", desc: "El de siempre: bordes negros y letras grandes." },
  { id: "minimal", nombre: "Minimalista", desc: "Limpio y suave: esquinas redondas, sombras ligeras." },
];

export function temaActual() {
  try {
    const t = localStorage.getItem(CLAVE);
    return TEMAS.some((x) => x.id === t) ? t : "clasico";
  } catch {
    return "clasico";
  }
}

export function aplicarTema(id = temaActual()) {
  document.documentElement.dataset.tema = id;
}

export function guardarTema(id) {
  try { localStorage.setItem(CLAVE, id); } catch { /* sin espacio: solo cambia en esta visita */ }
  aplicarTema(id);
}

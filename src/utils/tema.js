// Tema de la pantalla (Clásico o Minimalista). Se guarda en este navegador y se pone
// como <html data-tema="..."> antes de dibujar la app, para que no parpadee.
// Los estilos del Minimalista están en src/styles/temaMinimal.css.
import { useSyncExternalStore } from "react";

const CLAVE = "maqsol_tema";
const avisar = new Set(); // quienes quieren enterarse cuando cambia el tema
export const TEMAS = [
  { id: "clasico", nombre: "Clásico", desc: "Bordes negros" },
  { id: "minimal", nombre: "Minimalista", desc: "Suave y redondeado" },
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
  avisar.forEach((fn) => fn());
}

const suscribirTema = (fn) => { avisar.add(fn); return () => avisar.delete(fn); };

// tema actual que se actualiza solo al cambiarlo (para el fondo y el vidrio, que son solo del Minimalista)
export function useTema() {
  return useSyncExternalStore(suscribirTema, temaActual);
}

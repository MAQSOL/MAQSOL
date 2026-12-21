// Botón "Descargar app": guarda el aviso de instalación que manda Chrome (beforeinstallprompt)
// para lanzarlo cuando la persona toque el botón. Se importa en main.jsx para no perder el aviso,
// que Chrome puede mandar antes de que se pinte el Panel.
let aviso = null;
const oyentes = new Set();
const avisar = () => oyentes.forEach((f) => f());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // sin la barrita de Chrome: se instala con nuestro botón
    aviso = e;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    aviso = null;
    avisar();
  });
}

// ya está abierta como app (instalada)
export const yaInstalada = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

export const puedeInstalar = () => !!aviso;

export const escucharInstalar = (f) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};

// abre la ventanita de Chrome "¿Instalar MAQSISTEM?"; true si la instaló
export async function instalar() {
  if (!aviso) return false;
  const e = aviso;
  aviso = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  avisar();
  return outcome === "accepted";
}

// iPhone / iPad: Safari no tiene botón de instalar; se hace con "Agregar a pantalla de inicio"
export const esIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

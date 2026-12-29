// Animación de la pantalla de carga ("Iniciando sistema…"). Se guarda en este navegador
// porque se muestra antes de que cargue el perfil del usuario.
const CLAVE = "maqsol_carga";
export const ESTILOS_CARGA = [
  { id: "bolitas", nombre: "Bolitas" },
  { id: "barra", nombre: "Barra" },
  { id: "balancin", nombre: "Balancín" },
  { id: "maquina", nombre: "Máquina" },
];

export function estiloCarga() {
  try {
    const e = localStorage.getItem(CLAVE);
    return ESTILOS_CARGA.some((x) => x.id === e) ? e : "bolitas";
  } catch {
    return "bolitas";
  }
}

export function guardarEstiloCarga(id) {
  try { localStorage.setItem(CLAVE, id); } catch { /* sin espacio: solo cambia en esta visita */ }
}

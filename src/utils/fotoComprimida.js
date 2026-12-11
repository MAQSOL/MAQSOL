// Achica una foto del celular a JPEG ligero (para guardarla junto al reporte sin pesar de más).
// Devuelve "data:image/jpeg;base64,..." de menos de ~350 KB.
export async function fotoComprimida(archivo, ladoMax = 1280) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error("No se pudo leer la foto."));
      i.src = url;
    });
    let lado = ladoMax;
    for (let intento = 0; intento < 5; intento++) {
      const escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * escala);
      c.height = Math.round(img.height * escala);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const dato = c.toDataURL("image/jpeg", 0.62);
      if (dato.length <= 350000) return dato;
      lado = Math.round(lado * 0.75);
    }
    throw new Error("La foto es muy pesada.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

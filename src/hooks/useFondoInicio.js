// Fondo de Inicio: una imagen detrás de todo y las tarjetas como vidrio (liquid glass).
// Cada usuario elige el suyo (un fondo prediseñado o su propia foto) y cuánto vidrio/desenfoque quiere.
// Se guarda en su cuenta (user_metadata.fondo) para verlo igual en cualquier equipo.
// La foto se sube al almacenamiento (bucket chat-adjuntos, en la carpeta del usuario).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { supabase } from "../supabaseClient";
import { useAuth } from "../contexts/AuthContext";
import { comprimirImagen } from "../utils/imagenes";
import { useTema } from "../utils/tema";

const BUCKET = "chat-adjuntos";
const DURA = 60 * 60 * 24 * 7;

// fondos prediseñados: fotos (public/fondos, con miniatura para el selector) y "nubes" de color difuminadas
export const FONDOS = {
  foto01: { nombre: "Ondas", css: 'url("/fondos/fondo-01.jpg")', mini: "/fondos/fondo-01-mini.jpg" },
  foto02: { nombre: "Líquido", css: 'url("/fondos/fondo-02.jpg")', mini: "/fondos/fondo-02-mini.jpg" },
  foto03: { nombre: "Aurora roja", css: 'url("/fondos/fondo-03.jpg")', mini: "/fondos/fondo-03-mini.jpg" },
  foto04: { nombre: "Bruma azul", css: 'url("/fondos/fondo-04.jpg")', mini: "/fondos/fondo-04-mini.jpg" },
  foto05: { nombre: "Nubes doradas", css: 'url("/fondos/fondo-05.jpg")', mini: "/fondos/fondo-05-mini.jpg" },
  foto06: { nombre: "Noche azul", css: 'url("/fondos/fondo-06.jpg")', mini: "/fondos/fondo-06-mini.jpg" },
  foto07: { nombre: "Verde", css: 'url("/fondos/fondo-07.jpg")', mini: "/fondos/fondo-07-mini.jpg" },
  foto08: { nombre: "Ocaso", css: 'url("/fondos/fondo-08.jpg")', mini: "/fondos/fondo-08-mini.jpg" },
  foto09: { nombre: "Crepúsculo", css: 'url("/fondos/fondo-09.jpg")', mini: "/fondos/fondo-09-mini.jpg" },
  foto10: { nombre: "Amanecer", css: 'url("/fondos/fondo-10.jpg")', mini: "/fondos/fondo-10-mini.jpg" },
  foto11: { nombre: "Brasa", css: 'url("/fondos/fondo-11.jpg")', mini: "/fondos/fondo-11-mini.jpg" },
  foto12: { nombre: "Espiral", css: 'url("/fondos/fondo-12.jpg")', mini: "/fondos/fondo-12-mini.jpg" },
  foto13: { nombre: "Sombra", css: 'url("/fondos/fondo-13.jpg")', mini: "/fondos/fondo-13-mini.jpg" },
  foto14: { nombre: "Pirámide", css: 'url("/fondos/fondo-14.jpg")', mini: "/fondos/fondo-14-mini.jpg" },
  foto15: { nombre: "Arcos", css: 'url("/fondos/fondo-15.jpg")', mini: "/fondos/fondo-15-mini.jpg" },
  foto16: { nombre: "Cubo", css: 'url("/fondos/fondo-16.jpg")', mini: "/fondos/fondo-16-mini.jpg" },
  foto17: { nombre: "Neón", css: 'url("/fondos/fondo-17.jpg")', mini: "/fondos/fondo-17-mini.jpg" },
  foto18: { nombre: "Turquesa", css: 'url("/fondos/fondo-18.jpg")', mini: "/fondos/fondo-18-mini.jpg" },
  foto19: { nombre: "Esfera", css: 'url("/fondos/fondo-19.jpg")', mini: "/fondos/fondo-19-mini.jpg" },
  foto20: { nombre: "Horizonte", css: 'url("/fondos/fondo-20.jpg")', mini: "/fondos/fondo-20-mini.jpg" },
  aurora: { nombre: "Aurora", css: "radial-gradient(60% 55% at 15% 20%, #6d5dfc 0%, transparent 60%), radial-gradient(50% 50% at 85% 15%, #19c3b4 0%, transparent 60%), radial-gradient(55% 60% at 70% 85%, #c24bd8 0%, transparent 60%), radial-gradient(45% 45% at 20% 90%, #2f7ff0 0%, transparent 60%), linear-gradient(135deg, #141a3a, #1d2350)" },
  atardecer: { nombre: "Atardecer", css: "radial-gradient(60% 55% at 20% 20%, #ff8a4c 0%, transparent 60%), radial-gradient(55% 55% at 85% 25%, #ff4f81 0%, transparent 60%), radial-gradient(60% 60% at 60% 90%, #8b3bd6 0%, transparent 60%), linear-gradient(135deg, #3a1340, #5b1f4e)" },
  oceano: { nombre: "Océano", css: "radial-gradient(60% 55% at 15% 25%, #2bb6e8 0%, transparent 60%), radial-gradient(55% 55% at 85% 20%, #1a73e8 0%, transparent 60%), radial-gradient(60% 60% at 55% 90%, #14b8a6 0%, transparent 60%), linear-gradient(135deg, #0b2440, #0f3557)" },
  bosque: { nombre: "Bosque", css: "radial-gradient(60% 55% at 20% 20%, #59c173 0%, transparent 60%), radial-gradient(55% 55% at 85% 30%, #c3d94e 0%, transparent 55%), radial-gradient(60% 60% at 50% 95%, #1f8a70 0%, transparent 60%), linear-gradient(135deg, #10291f, #173a2c)" },
  vino: { nombre: "Vino", css: "radial-gradient(60% 55% at 20% 20%, #c2334d 0%, transparent 60%), radial-gradient(55% 55% at 85% 25%, #e0915b 0%, transparent 55%), radial-gradient(60% 60% at 55% 95%, #7a1f3d 0%, transparent 60%), linear-gradient(135deg, #2a0f17, #45131f)" },
  grafito: { nombre: "Grafito", css: "radial-gradient(60% 55% at 20% 20%, #6b7280 0%, transparent 60%), radial-gradient(55% 55% at 85% 25%, #9ca3af 0%, transparent 55%), radial-gradient(60% 60% at 55% 95%, #374151 0%, transparent 60%), linear-gradient(135deg, #111317, #1f2329)" },
};
// lo que se cambió en esta pestaña, compartido entre el botón de Inicio y el menú de perfil
let compartido = { uid: null, cambios: null, vista: "" };
const avisos = new Set();
const suscribir = (fn) => { avisos.add(fn); return () => avisos.delete(fn); };
const leer = () => compartido;
const poner = (uid, cambio) => {
  const base = compartido.uid === uid ? compartido : { uid, cambios: null, vista: "" };
  compartido = { ...base, ...cambio(base) };
  avisos.forEach((fn) => fn());
};

export const VIDRIO_INICIAL = { alfa: 58, blur: 20 };

export function useFondoInicio() {
  const { user } = useAuth();
  const guardado = user?.user_metadata?.fondo || null;
  const uid = user?.id || null;
  const memoria = useSyncExternalStore(suscribir, leer);
  const propio = memoria.uid === uid ? memoria : { cambios: null, vista: "" };
  const cambios = propio.cambios; // lo que se movió y falta (o ya se mandó) guardar
  const vista = propio.vista; // foto recién elegida (se ve antes de terminar de subir)
  const setCambios = (fn) => poner(uid, (b) => ({ cambios: fn(b.cambios) }));
  const setVista = (v) => poner(uid, () => ({ vista: v }));
  const [firmada, setFirmada] = useState({ ruta: "", url: "" });
  const [subiendo, setSubiendo] = useState(false);
  const timer = useRef(null);

  const f = { preset: "aurora", ...VIDRIO_INICIAL, ...(guardado || {}), ...(cambios || {}) };
  // sin nada guardado: encendido en el tema Minimalista; en Clásico solo si la persona lo prende
  // el fondo con foto y el vidrio son solo del tema Minimalista; en el Clásico no se ponen
  const tema = useTema();
  const activo = tema === "minimal" && (f.encendido ?? true);

  useEffect(() => {
    if (!f.ruta) return;
    let vivo = true;
    const ruta = f.ruta;
    supabase.storage.from(BUCKET).createSignedUrl(ruta, DURA).then(({ data }) => { if (vivo) setFirmada({ ruta, url: data?.signedUrl || "" }); });
    return () => { vivo = false; };
  }, [f.ruta]);

  const guardar = (nuevo) => supabase.auth.updateUser({ data: { fondo: nuevo } }).then(({ error }) => {
    if (error) alert("No se pudo guardar tu fondo: " + error.message);
  });
  const cambiar = (cambio, inmediato = false) => {
    const nuevo = { ...f, ...cambio };
    setCambios((c) => ({ ...(c || {}), ...cambio }));
    clearTimeout(timer.current);
    if (inmediato) guardar(nuevo);
    else timer.current = setTimeout(() => guardar(nuevo), 600);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const subirFoto = async (archivo) => {
    if (!archivo || !user?.id) return;
    setSubiendo(true);
    try {
      const blob = await comprimirImagen(archivo, 2400, 0.84);
      setVista(URL.createObjectURL(blob));
      const path = `${user.id}/fondo-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      cambiar({ preset: "foto", ruta: path, encendido: true }, true);
    } catch (err) {
      setVista("");
      alert("No se pudo subir la foto: " + (err.message || err));
    } finally {
      setSubiendo(false);
    }
  };

  const urlFoto = vista || (f.ruta && firmada.ruta === f.ruta ? firmada.url : "");
  const imagen = f.preset === "foto"
    ? (urlFoto ? `url("${urlFoto}")` : FONDOS.grafito.css)
    : (FONDOS[f.preset] || FONDOS.aurora).css;

  return {
    activo, ajustes: f, imagen, urlFoto, subiendo, cambiar, subirFoto,
    vars: activo ? { "--vidrio-alfa": Math.max(35, f.alfa) / 100, "--vidrio-blur": f.blur + "px" } : {},
  };
}

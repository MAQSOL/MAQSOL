/* global process, Buffer */
// Conexiones reales del bot: WhatsApp Cloud API de Meta y la base de datos de Supabase.
// (Las pruebas usan otras de mentiras con la misma forma.)

const API = () => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v23.0"}`;
const TOKEN = () => process.env.WHATSAPP_TOKEN;
const PHONE_ID = () => process.env.WHATSAPP_PHONE_ID;

async function graph(ruta, opciones = {}) {
  const r = await fetch(`${API()}/${ruta}`, { ...opciones, headers: { Authorization: `Bearer ${TOKEN()}`, ...(opciones.headers || {}) } });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${cuerpo?.error?.message || "error"}`);
  return cuerpo;
}
const enviar = (to, mensaje) => graph(`${PHONE_ID()}/messages`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...mensaje })
});
// los botones de WhatsApp aceptan máximo 20 letras
const botonesWA = (bs) => bs.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } }));

export const wa = {
  texto: (to, body) => enviar(to, { type: "text", text: { body: body.slice(0, 4096), preview_url: false } }),
  botones: (to, body, bs) => enviar(to, { type: "interactive", interactive: { type: "button", body: { text: body.slice(0, 1024) }, action: { buttons: botonesWA(bs) } } }),
  // sube el PDF a WhatsApp y lo manda; si trae botones, va como mensaje con botones y el PDF arriba
  async documento(to, { nombre, bytes }, caption, bs = []) {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", "application/pdf");
    form.append("file", new Blob([bytes], { type: "application/pdf" }), nombre);
    const { id } = await graph(`${PHONE_ID()}/media`, { method: "POST", body: form });
    if (bs.length) {
      return enviar(to, { type: "interactive", interactive: { type: "button", header: { type: "document", document: { id, filename: nombre } },
        body: { text: caption.slice(0, 1024) }, action: { buttons: botonesWA(bs) } } });
    }
    return enviar(to, { type: "document", document: { id, filename: nombre, caption: caption.slice(0, 1024) } });
  }
};

// foto que mandó el operador → "data:image/jpeg;base64,..."
export async function bajarImagen(mediaId) {
  try {
    const { url, mime_type } = await graph(mediaId);
    const r = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN()}` } });
    if (!r.ok) return null;
    const tipo = /png/.test(mime_type || "") ? "image/png" : "image/jpeg";
    return `data:${tipo};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

// ---- Supabase con la llave del servidor (service_role): solo vive en Vercel, nunca en la página ----
const SB = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SB_KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
async function sb(ruta, opciones = {}) {
  const r = await fetch(`${SB()}/rest/v1/${ruta}`, {
    ...opciones,
    // llave nueva de Supabase (sb_secret_…): va solo en apikey. La vieja (service_role, eyJ…) también en Authorization.
    headers: { apikey: SB_KEY(), ...(/^eyJ/.test(SB_KEY() || "") ? { Authorization: `Bearer ${SB_KEY()}` } : {}), "Content-Type": "application/json", ...(opciones.headers || {}) }
  });
  const cuerpo = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${cuerpo.slice(0, 200)}`);
  // al guardar (return=minimal) Supabase contesta 201 sin nada escrito: eso es "listo", no un error
  return cuerpo ? JSON.parse(cuerpo) : null;
}
const rpc = (fn, args) => sb(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
// la función todavía no existe en Supabase (falta correr su SQL)
const faltaFuncion = (e) => /PGRST202|Could not find the function|404/.test(String(e?.message || e));

const LEER = ["alquileres", "equipos_internos", "colaboradores", "asistencias"];

// db para un mensaje: guarda los ids ya atendidos (Meta a veces manda el mismo dos veces)
export function crearDb() {
  let vistos = [];
  const leerFila = async (tel) => (await sb(`whatsapp_bot?id=eq.${encodeURIComponent(tel)}&select=data`))[0]?.data || {};
  const escribir = (tel, data) => sb("whatsapp_bot", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ id: tel, data, updated_at: new Date().toISOString() })
  });
  return {
    // true si ya se había atendido este mensaje; si no, lo apunta
    async yaVisto(tel, msgId) {
      const fila = await leerFila(tel);
      vistos = Array.isArray(fila._vistos) ? fila._vistos : [];
      if (vistos.includes(msgId)) return true;
      vistos = [...vistos, msgId].slice(-30);
      await escribir(tel, { ...fila, _vistos: vistos });
      return false;
    },
    operador: (tel) => rpc("bot_operador", { p_tel: tel }),
    // entrar al bot con usuario + NIP (los del QR)
    entrarUsuario: (usuario, nip) => rpc("bot_entrar_usuario", { p_usuario: usuario, p_nip: nip }),
    // Telegram: de qué teléfono es cada chat (se guarda cuando el operador comparte su número)
    telDeChat: async (chatId) => (await leerFila(`tg:${chatId}`)).tel || "",
    guardarChat: async (chatId, tel) => escribir(`tg:${chatId}`, { ...(await leerFila(`tg:${chatId}`)), tel, desde: new Date().toISOString() }),
    // grupo de Telegram de los jefes (se activa con /activar en el grupo)
    grupoJefes: async () => String((await leerFila("config:grupo_jefes")).chatId || ""),
    // avisos de equipos (rentas y equipos internos) y asistencia automática (colaboradores y asistencias): solo estas tablas
    async filas(tabla) {
      if (!LEER.includes(tabla)) throw new Error("Tabla no permitida: " + tabla);
      return ((await sb(`${tabla}?select=id,data`)) || []).map((r) => ({ ...(r.data || {}), id: r.id }));
    },
    async fila(tabla, id) {
      if (!LEER.includes(tabla)) throw new Error("Tabla no permitida: " + tabla);
      const r = ((await sb(`${tabla}?id=eq.${encodeURIComponent(id)}&select=id,data`)) || [])[0];
      return r ? { ...(r.data || {}), id: r.id } : null;
    },
    // asistencia automática: solo se escribe la semana de asistencias
    guardarFila: (tabla, id, data) => {
      if (tabla !== "asistencias") throw new Error("Tabla no permitida: " + tabla);
      return sb(tabla, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id, data, updated_at: new Date().toISOString() }) });
    },
    config: (clave) => leerFila("config:" + clave),
    guardarConfig: (clave, data) => escribir("config:" + clave, data),
    guardarGrupoJefes: (chatId) => escribir("config:grupo_jefes", { chatId: String(chatId || ""), desde: new Date().toISOString() }),
    // soporte: la persona que da acceso para registrar la entrada fuera de horario (se activa con /soporte en el grupo)
    soporte: async () => String((await leerFila("config:soporte")).chatId || ""),
    guardarSoporte: (chatId, nombre) => escribir("config:soporte", { chatId: String(chatId || ""), nombre: nombre || "", desde: new Date().toISOString() }),
    // permiso del día para registrar la entrada después de la hora límite: { fecha, estado, razon, hora, chatId }
    permiso: (colab) => leerFila(`permiso:${colab}`),
    guardarPermiso: (colab, data) => escribir(`permiso:${colab}`, data),
    // todos los chats de Telegram ya ligados a un teléfono (para los mensajes de las 8 y las 6)
    async chatsTelegram() {
      const filas = await sb("whatsapp_bot?id=like.tg:*&select=id,data");
      return filas.filter((f) => f.data?.tel).map((f) => ({ chatId: f.id.slice(3), tel: f.data.tel, avisos: f.data.avisos || {} }));
    },
    async apuntarAviso(chatId, tipo, fechaISO) {
      const fila = await leerFila(`tg:${chatId}`);
      return escribir(`tg:${chatId}`, { ...fila, avisos: { ...(fila.avisos || {}), [tipo]: fechaISO } });
    },
    async estado(tel) { const { _vistos, ...resto } = await leerFila(tel); void _vistos; return resto; },
    guardarEstado: (tel, est) => escribir(tel, { ...est, _vistos: vistos }),
    marcar: (colab, tipo, horo) => rpc("bot_marcar", { p_colaborador: colab, p_tipo: tipo, p_horometro: horo }),
    marcarHora: (colab, tipo, horo, hora) => rpc("bot_marcar_hora", { p_colaborador: colab, p_tipo: tipo, p_horometro: horo, p_hora: hora }),
    marcarPersonal: (colab, tipo) => rpc("bot_marcar_personal", { p_colaborador: colab, p_tipo: tipo }),
    // zona horaria del celular del trabajador (ver _bot/zona.js)
    zona: async (colab) => String((await leerFila(`zona:${colab}`)).zona || ""),
    guardarZona: (colab, zona) => escribir(`zona:${colab}`, { zona, desde: new Date().toISOString() }),
    // marcar con la hora de SU zona (hora "HH:MM" ya calculada en esa zona). Sin el SQL zona_horaria.sql
    // se usa lo de antes: Cancún con la hora del servidor, o la hora dada (como "sin señal").
    async marcarEn(colab, tipo, horo, { hora, zona, sinSenal = false, origen = "app" }) {
      try {
        return await rpc("bot_marcar_zona", { p_colaborador: colab, p_tipo: tipo, p_horometro: horo, p_hora: hora, p_zona: zona, p_sin_senal: !!sinSenal, p_origen: origen });
      } catch (e) {
        if (!faltaFuncion(e)) throw e;
        return zona === "America/Cancun" && !sinSenal
          ? rpc("bot_marcar", { p_colaborador: colab, p_tipo: tipo, p_horometro: horo })
          : rpc("bot_marcar_hora", { p_colaborador: colab, p_tipo: tipo, p_horometro: horo, p_hora: hora });
      }
    },
    async marcarPersonalEn(colab, tipo, { hora, zona, sinSenal = false, origen = "telegram" }) {
      try {
        return await rpc("bot_marcar_personal_zona", { p_colaborador: colab, p_tipo: tipo, p_hora: hora, p_zona: zona, p_sin_senal: !!sinSenal, p_origen: origen });
      } catch (e) {
        if (!faltaFuncion(e)) throw e;
        return rpc("bot_marcar_personal", { p_colaborador: colab, p_tipo: tipo });
      }
    },
    guardarFoto: (colab, tipo, contenido) => rpc("bot_guardar_foto", { p_colaborador: colab, p_tipo: tipo, p_contenido: contenido }),
    guardarReporte: (colab, reporte) => rpc("bot_guardar_reporte", { p_colaborador: colab, p_reporte: reporte }),
    async archivos(colab, fechaISO) {
      const filas = await sb(`reporte_qr_archivos?select=data&data->>colaborador=eq.${encodeURIComponent(colab)}&data->>fecha=eq.${fechaISO}`);
      return Object.fromEntries(filas.map((f) => [f.data.tipo, f.data.contenido]));
    }
  };
}

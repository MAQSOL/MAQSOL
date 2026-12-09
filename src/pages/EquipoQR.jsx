import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import logo from "../assets/logo.png";
import { descargarFichaEquipoPDF } from "../utils/fichaEquipo";
import { conHoras } from "../utils/horometro";
import CampoFecha from "../components/CampoFecha";
import ContactoSoporte from "../components/ContactoSoporte";

const fFecha = (f) => {
  if (!f) return "";
  const d = new Date(f + "T00:00:00");
  return isNaN(d) ? "" : d.toLocaleDateString("es-MX", {day:'2-digit',month:'2-digit',year:'numeric'});
};
const hoyISO = () => new Date().toISOString().slice(0, 10);

const pagina = { minHeight: "100vh", background: "#fff", padding: "18px 14px 40px", boxSizing: "border-box", fontFamily: "inherit" };
const tarjeta = { background: "#fff", border: "1px solid #e6e8ec", borderRadius: 14, padding: "clamp(20px, 3vw, 34px)", maxWidth: 1100, margin: "0 auto 16px", boxShadow: "0 2px 10px rgba(0,0,0,.07)", boxSizing: "border-box" };
const etiqueta = { fontSize: 11, fontWeight: 700, color: "#888", letterSpacing: 0.4, marginBottom: 4, display: "block" };
const campo = { width: "100%", boxSizing: "border-box", padding: "14px 12px", border: "1px solid #d8d8d8", borderRadius: 0, fontSize: 16, background: "#fff" };
const botonGrande = { width: "100%", padding: "18px 16px", border: "none", borderRadius: 0, fontSize: 18, fontWeight: 800, cursor: "pointer" };

function Encabezado() {
  return (
    <div style={{ maxWidth: 1100, margin: "0 auto 18px", display: "flex", alignItems: "center", gap: 16 }}>
      <img src={logo} alt="MAQSOL" style={{ height: 84 }} />
      <div>
        <div style={{ fontWeight: 800, letterSpacing: 3, fontSize: 24 }}>MAQSOL</div>
        <div style={{ fontSize: 14, color: "#777" }}>Maquinaria Soporte y Logística</div>
      </div>
    </div>
  );
}

function Historial({ lista, max }) {
  const ordenada = (lista || []).slice().sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const visibles = max ? ordenada.slice(0, max) : ordenada;
  if (!visibles.length) return <p style={{ color: "#999", margin: 0 }}>Aún no hay mantenimientos registrados.</p>;
  return visibles.map((m, i) => (
    <div key={m.mid || i} style={{ borderTop: i ? "1px solid #eee" : "none", padding: "14px 0", textTransform: "uppercase", letterSpacing: 0.6, wordSpacing: 3 }}>
      {m.horometro && (
        <div style={{ display: "inline-block", background: "#e65100", color: "#fff", fontWeight: 800, fontSize: 14, padding: "3px 10px", marginBottom: 6, letterSpacing: 0.3, textTransform: "none" }}>
          ⏱ {conHoras(m.horometro, "h")}
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <strong>{fFecha(m.fecha) || "Sin fecha"}</strong>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            padding: "2px 10px",
            borderRadius: 0,
            background: m.tipoMantto === "Preventivo" ? "#e8f5e9" : "#fff3c4",
            color: m.tipoMantto === "Preventivo" ? "#2e7d32" : "#8a6400"
          }}
        >
          {m.tipoMantto}
        </span>
      </div>
      <div style={{ fontSize: 14.5, margin: "6px 0", whiteSpace: "pre-wrap", lineHeight: 1.65 }}>{m.descripcion || "Sin descripción"}</div>
      {m.realizadoPor && <div style={{ fontSize: 12.5, color: "#888" }}>Realizó: {m.realizadoPor}</div>}
    </div>
  ));
}

function DatosEquipo({ eq }) {
  const filas = [
    ["Año", eq.anio], ["Motor", eq.motor], ["Capacidad de carga", eq.capacidad], ["Altura máx. de trabajo", eq.alturaMaxima], ["Combustible", eq.combustible],
    ["Horómetro actual", conHoras(eq.horometro)], ["Próximo mantenimiento", fFecha(eq.proximoMantto)]
  ].filter(([, v]) => v);
  return (
    <>
      {eq.fotoUrl && <img src={eq.fotoUrl} alt={eq.tipo} style={{ width: "100%", maxHeight: 240, objectFit: "contain", background: "#fafafa", borderRadius: 0, marginBottom: 14 }} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 14 }}>
        {filas.map(([k, v]) => (
          <div key={k}>
            <span style={etiqueta}>{k.toUpperCase()}</span>
            <div style={{ fontSize: 16 }}>{v}</div>
          </div>
        ))}
      </div>
    </>
  );
}

// Lista de renglones con botón "+ Agregar" (filtros, insumos, refacciones)
function ListaRenglones({ titulo, campos, filas, onCambio, textoAgregar, nuevo }) {
  const cambiar = (i, k, v) => onCambio(filas.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
  return (
    <div style={{ marginBottom: 18 }}>
      {titulo && <label style={etiqueta}>{titulo}</label>}
      {filas.map((f, i) => (
        <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
          {campos.map((c) => (
            <input key={c.k} style={{ ...campo, flex: c.flex || 1, minWidth: c.min || 110, width: "auto" }} value={f[c.k] || ""} placeholder={c.ph} onChange={(e) => cambiar(i, c.k, e.target.value)} />
          ))}
          <button type="button" title="Quitar" onClick={() => onCambio(filas.filter((_, j) => j !== i))} style={{ border: "1px solid #d8d8d8", background: "#fff", color: "#c62828", fontWeight: 800, fontSize: 18, width: 48, cursor: "pointer", borderRadius: 0 }}>✕</button>
        </div>
      ))}
      <button type="button" className="btn-sys" style={{ padding: "9px 16px", fontSize: 14, fontWeight: 800 }} onClick={() => onCambio([...filas, { ...nuevo }])}>
        + {textoAgregar}
      </button>
    </div>
  );
}

// Filtros: los que tiene registrados el equipo (se marcan) + otros escritos a mano
function SeccionFiltros({ catalogo, usados, manuales, onUsados, onManuales }) {
  return (
    <div style={{ marginBottom: 6 }}>
      {catalogo.length > 0 && (
        <>
          <div style={{ fontSize: 13, color: "#666", margin: "0 0 8px" }}>Marca los filtros del equipo que se cambiaron:</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {catalogo.map((f) => {
              const si = usados.includes(f.id);
              return (
                <button key={f.id} type="button" onClick={() => onUsados(si ? usados.filter((x) => x !== f.id) : [...usados, f.id])}
                  style={{ border: "2px solid " + (si ? "#1f8b4c" : "#d8d8d8"), background: si ? "#eaf7ef" : "#fff", color: si ? "#1b6e3d" : "#333", fontWeight: 700, fontSize: 14, padding: "9px 12px", cursor: "pointer", borderRadius: 0, textAlign: "left" }}>
                  {si ? "✓ " : ""}{[f.tipo, f.marca, f.parte].filter(Boolean).join(" · ") || "Filtro"}
                </button>
              );
            })}
          </div>
        </>
      )}
      <ListaRenglones campos={CAMPOS_FILTRO} filas={manuales} onCambio={onManuales} nuevo={{ tipo: "", marca: "", parte: "" }}
        textoAgregar={catalogo.length ? "Agregar otro filtro" : "Agregar filtro"} />
    </div>
  );
}

const CAMPOS_FILTRO = [{ k: "tipo", ph: "Tipo (ej. Aceite, Aire, Combustible)", flex: 2, min: 170 }, { k: "marca", ph: "Marca" }, { k: "parte", ph: "No. de parte" }];
const CAMPOS_INSUMO = [{ k: "descripcion", ph: "Insumo (ej. Aceite 15W40, grasa, anticongelante)", flex: 3, min: 190 }, { k: "cantidad", ph: "Cantidad (ej. 20 L)" }];
const CAMPOS_REFACCION = [{ k: "descripcion", ph: "Refacción o material (ej. Manguera hidráulica)", flex: 3, min: 190 }, { k: "parte", ph: "No. de parte" }, { k: "cantidad", ph: "Cantidad" }];
const lleno = (o) => Object.values(o).some((v) => String(v || "").trim());
const formMecanicoNuevo = (realizadoPor = "") => ({
  tipoMantto: "Preventivo", fecha: hoyISO(), horometro: "", descripcion: "", proximoMantto: "", realizadoPor,
  filtrosUsados: [], filtrosManuales: [], cambioFiltros: null, insumos: [], refacciones: []
});
const tituloSeccion = (t) => <div style={{ fontSize: 15, fontWeight: 800, margin: "18px 0 10px", paddingTop: 14, borderTop: "1px solid #eee" }}>{t}</div>;

// Mecánico (interno o externo) SIN cuenta: escribe su nombre y el trabajo.
// Se guarda con la función registrar_mantto_qr (supabase/mantto_qr.sql): solo AGREGA un registro.
function PanelMecanico({ token, eq, onGuardado }) {
  const [filtros, setFiltros] = useState([]);
  const [form, setForm] = useState(() => formMecanicoNuevo());
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    let vivo = true;
    supabase.rpc("filtros_equipo_qr", { p_token: token }).then(({ data, error }) => {
      if (vivo && !error && Array.isArray(data)) setFiltros(data);
    });
    return () => { vivo = false; };
  }, [token]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function guardar(e) {
    e.preventDefault();
    if (!form.descripcion.trim()) return alert("Escribe qué trabajo se hizo.");
    if (!form.realizadoPor.trim()) return alert("Escribe el nombre de quien hizo el trabajo.");
    setGuardando(true);
    setAviso("");
    try {
      // preventivo: filtros + insumos · correctivo: filtros (si se cambiaron) + refacciones + insumos
      const conFiltros = form.tipoMantto === "Preventivo" || form.cambioFiltros === true;
      const { data, error } = await supabase.rpc("registrar_mantto_qr", {
        p_token: token,
        p_mantto: {
          tipoMantto: form.tipoMantto,
          fecha: form.fecha,
          horometro: form.horometro,
          proximoMantto: form.proximoMantto,
          descripcion: form.descripcion,
          realizadoPor: form.realizadoPor,
          filtrosUsados: conFiltros ? form.filtrosUsados : [],
          filtrosManuales: conFiltros ? form.filtrosManuales.filter(lleno) : [],
          insumosLista: form.insumos.filter(lleno),
          refacciones: form.tipoMantto === "Correctivo" ? form.refacciones.filter(lleno) : []
        }
      });
      if (error) throw new Error(/registrar_mantto_qr|PGRST202/.test(error.message || "") ? "falta activar esta función en el sistema (avisa a la oficina de MAQSOL)." : error.message);
      if (!data || !data.ok) throw new Error((data && data.error) || "intenta de nuevo.");
      setForm((f) => formMecanicoNuevo(f.realizadoPor));
      setAviso("✓ Registro guardado en el historial del equipo.");
      await onGuardado();
    } catch (err) {
      alert("No se pudo guardar: " + (err.message || err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <form onSubmit={guardar} style={tarjeta}>
        <h3 style={{ margin: "0 0 14px" }}>Registrar trabajo realizado</h3>

        <label style={etiqueta}>TIPO DE MANTENIMIENTO</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {["Preventivo", "Correctivo"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => set("tipoMantto", t)}
              style={{
                flex: 1,
                padding: "13px 8px",
                borderRadius: 0,
                fontSize: 16,
                fontWeight: 700,
                cursor: "pointer",
                // Correctivo en amarillo, Preventivo con el color de acento
                border: form.tipoMantto === t ? "2px solid " + (t === "Correctivo" ? "#e0a800" : "var(--acento)") : "1px solid #d8d8d8",
                background: form.tipoMantto === t ? (t === "Correctivo" ? "#ffc107" : "var(--acento)") : "#fff",
                color: form.tipoMantto === t ? (t === "Correctivo" ? "#111" : "#fff") : "#333"
              }}
            >
              {t}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
          <div>
            <label style={etiqueta}>FECHA</label>
            <CampoFecha style={campo}  value={form.fecha} onChange={(e) => set("fecha", e.target.value)} />
          </div>
          <div>
            <label style={etiqueta}>HORÓMETRO ACTUAL</label>
            <input style={campo} inputMode="decimal" value={form.horometro} onChange={(e) => set("horometro", e.target.value)} placeholder={eq.horometro || ""} />
          </div>
        </div>

        <label style={etiqueta}>¿QUÉ SE HIZO?</label>
        <textarea style={{ ...campo, minHeight: 190, marginBottom: 14, resize: "vertical" }} value={form.descripcion} onChange={(e) => set("descripcion", e.target.value)} placeholder="Ej. Cambio de aceite y filtros, revisión de mangueras…" required />

        {form.tipoMantto === "Preventivo" ? (
          <>
            {tituloSeccion("Filtros cambiados")}
            <SeccionFiltros catalogo={filtros} usados={form.filtrosUsados} manuales={form.filtrosManuales}
              onUsados={(v) => set("filtrosUsados", v)} onManuales={(v) => set("filtrosManuales", v)} />
            {tituloSeccion("Insumos")}
            <ListaRenglones campos={CAMPOS_INSUMO} filas={form.insumos} onCambio={(v) => set("insumos", v)} nuevo={{ descripcion: "", cantidad: "" }} textoAgregar="Agregar insumo" />
          </>
        ) : (
          <>
            {tituloSeccion("¿Se cambiaron filtros? (opcional)")}
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              {[[true, "Sí"], [false, "No"]].map(([v, t]) => (
                <button key={t} type="button" onClick={() => set("cambioFiltros", form.cambioFiltros === v ? null : v)}
                  style={{ padding: "9px 22px", border: "2px solid #111", borderRadius: 0, cursor: "pointer", fontWeight: 800, fontSize: 14, background: form.cambioFiltros === v ? "#111" : "#fff", color: form.cambioFiltros === v ? "#fff" : "#111" }}>
                  {t}
                </button>
              ))}
            </div>
            {form.cambioFiltros === true && (
              <SeccionFiltros catalogo={filtros} usados={form.filtrosUsados} manuales={form.filtrosManuales}
                onUsados={(v) => set("filtrosUsados", v)} onManuales={(v) => set("filtrosManuales", v)} />
            )}
            {tituloSeccion("Refacciones o materiales")}
            <ListaRenglones campos={CAMPOS_REFACCION} filas={form.refacciones} onCambio={(v) => set("refacciones", v)} nuevo={{ descripcion: "", parte: "", cantidad: "" }} textoAgregar="Agregar refacción o material" />
            {tituloSeccion("Insumos")}
            <ListaRenglones campos={CAMPOS_INSUMO} filas={form.insumos} onCambio={(v) => set("insumos", v)} nuevo={{ descripcion: "", cantidad: "" }} textoAgregar="Agregar insumo" />
          </>
        )}
        <div style={{ borderTop: "1px solid #eee", marginBottom: 14 }} />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
          <div>
            <label style={etiqueta}>PRÓXIMO MANTTO (opcional)</label>
            <CampoFecha style={campo}  value={form.proximoMantto} onChange={(e) => set("proximoMantto", e.target.value)} />
          </div>
          <div>
            <label style={etiqueta}>REALIZÓ (nombre del mecánico)</label>
            <input style={campo} value={form.realizadoPor} onChange={(e) => set("realizadoPor", e.target.value)} placeholder="Escribe tu nombre" required />
          </div>
        </div>

        {aviso && <p style={{ color: "#1f8b4c", fontWeight: 700, margin: "0 0 12px" }}>{aviso}</p>}
        <button type="submit" disabled={guardando} style={{ ...botonGrande, background: "#1f8b4c", color: "#fff", opacity: guardando ? 0.6 : 1 }}>
          {guardando ? "Guardando…" : "Guardar registro"}
        </button>
      </form>

      <div style={tarjeta}>
        <h3 style={{ margin: "0 0 10px" }}>Últimos mantenimientos</h3>
        <Historial lista={eq.mantenimientos} max={6} />
      </div>
    </>
  );
}

// ---------- Operador: inicia sesión con usuario + NIP y marca su entrada / salida ----------
// Solo ve y corrige su día de HOY (supabase/asistencia_qr_correccion.sql); la oficina lo confirma en Asistencias.
// Todo lo revisa el servidor (supabase/asistencia_qr.sql); la hora la pone el servidor y queda en Asistencias.
// se recuerda solo el usuario en este celular (nunca el NIP)
const leerOperador = () => { try { return localStorage.getItem("qr_usuario") || ""; } catch { return ""; } };

function PanelOperador({ token, horometroActual }) {
  const [activo, setActivo] = useState(undefined); // undefined = cargando, false = función no activada
  const [usuario, setUsuario] = useState(leerOperador);
  const [nip, setNip] = useState("");
  const [sesion, setSesion] = useState(null); // { id, nip, nombre, fecha, entrada, salida }
  const [horo, setHoro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState(null);
  const [corrigiendo, setCorrigiendo] = useState(null); // { entrada, salida } mientras corrige su día

  useEffect(() => {
    let vivo = true;
    supabase.rpc("operadores_qr", { p_token: token }).then(({ data, error }) => {
      if (vivo) setActivo(!error && !!data);
    });
    return () => { vivo = false; };
  }, [token]);

  async function entrar(e) {
    e.preventDefault();
    setRes(null);
    const u = usuario.trim().toLowerCase();
    if (!u) return setRes({ ok: false, error: "Escribe tu usuario." });
    if (!/^\d{4}$/.test(nip)) return setRes({ ok: false, error: "Escribe el NIP de 4 números." });
    setEnviando(true);
    const { data, error } = await supabase.rpc("entrar_operador_qr", { p_token: token, p_usuario: u, p_nip: nip });
    setEnviando(false);
    if (error || !data) return setRes({ ok: false, error: "No se pudo entrar. Revisa tu señal e intenta de nuevo." });
    if (!data.ok) {
      setNip(""); // NIP equivocado: el campo queda vacío para volver a escribirlo
      return setRes(data);
    }
    try { localStorage.setItem("qr_usuario", u); } catch { /* sin almacenamiento */ }
    setSesion({ id: data.id, nip, nombre: data.nombre, fecha: data.fecha, entrada: data.entrada, salida: data.salida });
    setNip("");
  }

  function salir() {
    setSesion(null);
    setRes(null);
    setHoro("");
    setCorrigiendo(null);
  }

  async function guardarCorreccion(e) {
    e.preventDefault();
    setRes(null);
    setEnviando(true);
    const { data, error } = await supabase.rpc("corregir_asistencia_qr", { p_token: token, p_colaborador: sesion.id, p_nip: sesion.nip, p_entrada: corrigiendo.entrada || "", p_salida: corrigiendo.salida || "" });
    setEnviando(false);
    if (error) return setRes({ ok: false, error: error.code === "PGRST202" ? "La corrección todavía no está activada. Avisa a la oficina de MAQSOL." : "No se pudo guardar. Revisa tu señal e intenta de nuevo." });
    if (!data.ok) {
      setRes(data);
      if (/NIP|intentos|no encontrado|usuario/i.test(data.error || "")) setSesion(null);
      return;
    }
    setSesion((s) => ({ ...s, entrada: data.entrada, salida: data.salida, fecha: data.fecha }));
    setCorrigiendo(null);
    setRes({ ok: true, corregido: true, nombre: sesion.nombre, fecha: data.fecha });
  }

  async function marcar(tipo) {
    setRes(null);
    setEnviando(true);
    const { data, error } = await supabase.rpc("marcar_asistencia_qr", { p_token: token, p_colaborador: sesion.id, p_nip: sesion.nip, p_tipo: tipo, p_horometro: horo.trim() || null });
    setEnviando(false);
    if (error || !data) return setRes({ ok: false, error: "No se pudo registrar. Revisa tu señal e intenta de nuevo." });
    setRes(data);
    if (data.ok) {
      setHoro("");
      setSesion((s) => ({ ...s, [tipo]: data.hora, fecha: data.fecha }));
    } else if (/NIP|intentos|no encontrado|usuario/i.test(data.error || "")) {
      setSesion(null); // el NIP cambió o lo dieron de baja: que vuelva a iniciar sesión
    }
  }

  const aviso = res && (res.ok ? (
    <div style={{ marginTop: 16, padding: "16px 18px", background: "#eaf7ef", borderLeft: "5px solid #1f8b4c" }}>
      <div style={{ fontSize: 20, fontWeight: 800, color: "#1b6e3d" }}>{res.corregido ? "✓ Corrección guardada" : <>✓ {res.tipo === "entrada" ? "Entrada" : "Salida"} registrada · {res.hora}</>}</div>
      <div style={{ fontSize: 14, color: "#333", marginTop: 4 }}>{res.nombre} · {res.fecha}</div>
    </div>
  ) : (
    <div style={{ marginTop: 16, padding: "14px 18px", background: "#fdecec", borderLeft: "5px solid #c62828", color: "#a32020", fontWeight: 700 }}>{res.error}</div>
  ));

  if (activo === undefined) return <div style={tarjeta}>Cargando…</div>;
  if (activo === false) return <div style={tarjeta}><h3 style={{ marginTop: 0 }}>Asistencia no disponible</h3><p style={{ color: "#666", margin: 0 }}>La asistencia por QR todavía no está activada. Avisa a la oficina de MAQSOL.</p></div>;

  // 1) iniciar sesión: usuario + NIP
  if (!sesion) {
    return (
      <form onSubmit={entrar} style={tarjeta}>
        <h3 style={{ margin: "0 0 4px" }}>Inicia sesión</h3>
        <p style={{ color: "#777", fontSize: 14, margin: "0 0 16px" }}>Escribe tu usuario y el NIP de 4 números. Si no tienes usuario, pídelo en la oficina.</p>
        <label style={etiqueta}>USUARIO</label>
        <input style={{ ...campo, marginBottom: 12 }} value={usuario} onChange={(e) => { setUsuario(e.target.value.replace(/\s/g, "")); setRes(null); }} placeholder="ej. darwin" autoCapitalize="none" autoCorrect="off" autoComplete="username" spellCheck={false} />
        <label style={etiqueta}>NIP</label>
        <input style={{ ...campo, letterSpacing: 10, fontSize: 22, textAlign: "center", marginBottom: 16 }} type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={nip} onChange={(e) => setNip(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="••••" />
        <button type="submit" disabled={enviando} style={{ ...botonGrande, background: "#1f8b4c", color: "#fff", opacity: enviando ? 0.6 : 1 }}>
          {enviando ? "Entrando…" : "Iniciar sesión"}
        </button>
        {aviso}
      </form>
    );
  }

  // 2) sesión abierta: marcar entrada / salida
  return (
    <>
      <div style={{ ...tarjeta, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 20px" }}>
        <span style={{ fontSize: 14 }}>Sesión: <strong>{sesion.nombre}</strong></span>
        <button onClick={salir} style={{ border: "none", background: "#eee", borderRadius: 0, padding: "8px 14px", cursor: "pointer", fontWeight: 700 }}>
          Cerrar sesión
        </button>
      </div>
      <div style={tarjeta}>
        <h3 style={{ margin: "0 0 12px" }}>Registrar asistencia</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
          {[["entrada", "ENTRADA DE HOY"], ["salida", "SALIDA DE HOY"]].map(([k, t]) => (
            <div key={k} style={{ padding: "12px 14px", background: sesion[k] ? "#eaf7ef" : "#f6f6f6", borderLeft: "4px solid " + (sesion[k] ? "#1f8b4c" : "#ccc") }}>
              <span style={etiqueta}>{t}</span>
              <div style={{ fontSize: 22, fontWeight: 800, color: sesion[k] ? "#1b6e3d" : "#aaa" }}>{sesion[k] || "—"}</div>
            </div>
          ))}
        </div>
        {(sesion.entrada || sesion.salida) && !corrigiendo && (
          <button onClick={() => { setRes(null); setCorrigiendo({ entrada: sesion.entrada || "", salida: sesion.salida || "" }); }}
            style={{ width: "100%", marginBottom: 16, padding: "10px 12px", background: "#fff", border: "2px solid #111", borderRadius: 0, fontWeight: 800, fontSize: 14, cursor: "pointer" }}>
            ✎ Me equivoqué: corregir mi hora de hoy
          </button>
        )}
        {corrigiendo && (
          <form onSubmit={guardarCorreccion} style={{ marginBottom: 16, padding: "14px 14px 16px", background: "#fff8e1", borderLeft: "4px solid #ffc107" }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Corregir mi día de hoy</div>
            <div style={{ fontSize: 13, color: "#6b5a00", marginBottom: 12 }}>Pon la hora correcta. La oficina verá la corrección antes de confirmarla.</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              {[["entrada", "ENTRADA"], ["salida", "SALIDA"]].map(([k, t]) => (
                <label key={k} style={etiqueta}>{t}
                  <input type="time" value={corrigiendo[k]} onChange={(e) => setCorrigiendo({ ...corrigiendo, [k]: e.target.value })} style={{ ...campo, marginTop: 4 }} />
                </label>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button type="button" onClick={() => { setCorrigiendo(null); setRes(null); }} style={{ ...botonGrande, background: "#eee", color: "#111" }}>Cancelar</button>
              <button type="submit" disabled={enviando} style={{ ...botonGrande, background: "#111", color: "#fff", opacity: enviando ? 0.6 : 1 }}>{enviando ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        )}
        <label style={etiqueta}>HORÓMETRO (opcional)</label>
        <input style={{ ...campo, marginBottom: 16 }} inputMode="decimal" value={horo} onChange={(e) => setHoro(e.target.value)} placeholder={horometroActual || ""} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button disabled={enviando || !!sesion.entrada} onClick={() => marcar("entrada")} style={{ ...botonGrande, background: "#1f8b4c", color: "#fff", opacity: enviando || sesion.entrada ? 0.45 : 1 }}>Marcar entrada</button>
          <button disabled={enviando} onClick={() => marcar("salida")} style={{ ...botonGrande, background: "#222", color: "#fff", opacity: enviando ? 0.6 : 1 }}>Marcar salida</button>
        </div>
        <p style={{ color: "#888", fontSize: 12.5, margin: "12px 0 0" }}>La hora se toma sola del servidor ({sesion.fecha}). Solo ves y corriges el día de hoy.</p>
        {aviso}
      </div>
    </>
  );
}

export default function EquipoQR() {
  const { token } = useParams();
  const [publico, setPublico] = useState(undefined); // undefined = cargando, null = no existe
  const [fase, setFase] = useState("elegir"); // elegir (¿quién eres?) | cliente | operador | mecanico

  const cargarPublico = useCallback(async () => {
    const { data, error } = await supabase.rpc("equipo_publico", { p_token: token });
    setPublico(error ? null : data || null);
  }, [token]);

  useEffect(() => {
    let vivo = true;
    supabase.rpc("equipo_publico", { p_token: token }).then(({ data, error }) => {
      if (vivo) setPublico(error ? null : data || null);
    });
    return () => {
      vivo = false;
    };
  }, [token]);

  if (publico === undefined) {
    return <div style={pagina}><Encabezado /><div style={tarjeta}>Cargando equipo…</div></div>;
  }

  if (publico === null) {
    return (
      <div style={pagina}>
        <Encabezado />
        <div style={tarjeta}>
          <h3 style={{ marginTop: 0 }}>Código no válido</h3>
          <p style={{ color: "#666", marginBottom: 0 }}>Este código QR no existe o fue reemplazado por uno nuevo. Pide una etiqueta actualizada a MAQSOL.</p>
        </div>
      </div>
    );
  }

  const titulo = `${publico.tipo || "Equipo"}`;
  const subtitulo = `${publico.marca || ""} ${publico.modelo || ""}`.trim() + (publico.serie ? ` · Serie ${publico.serie}` : "");

  return (
    <div style={pagina}>
      <Encabezado />

      {fase !== "elegir" && (
        <div style={{ maxWidth: 1100, margin: "0 auto 14px" }}>
          <button className="btn-sys" style={{ padding: "10px 18px", fontSize: 15, fontWeight: 800 }} onClick={() => setFase("elegir")}>
            ← Regresar
          </button>
        </div>
      )}

      <div style={tarjeta}>
        <h2 style={{ margin: "0 0 2px" }}>{titulo}</h2>
        <div style={{ color: "#777" }}>{subtitulo}</div>
      </div>

      {fase === "elegir" && (
        <div style={tarjeta}>
          <h3 style={{ margin: "0 0 14px", textAlign: "center" }}>¿Quién eres?</h3>
          <button className="btn-sys btn-excel" style={{ ...botonGrande, marginBottom: 16 }} onClick={() => setFase("operador")}>
            Soy operador
          </button>
          <button className="btn-sys" style={{ ...botonGrande, marginBottom: 16 }} onClick={() => setFase("mecanico")}>
            Soy mecánico
          </button>
          <button style={{ ...botonGrande, background: "var(--acento)", color: "#fff" }} onClick={() => setFase("cliente")}>
            Soy cliente
          </button>
        </div>
      )}

      {fase === "cliente" && (
        <>
          <div style={tarjeta}>
            <DatosEquipo eq={publico} />
            <button style={{ ...botonGrande, background: "var(--acento)", color: "#fff", marginTop: 18, fontSize: 16 }} onClick={() => descargarFichaEquipoPDF(publico, new URL(logo, window.location.href).href)}>
              Descargar ficha en PDF
            </button>
          </div>
          <div style={tarjeta}>
            <h3 style={{ margin: "0 0 10px" }}>Historial de mantenimientos</h3>
            <Historial lista={publico.mantenimientos} />
          </div>
        </>
      )}

      {fase === "operador" && (
        <>
          <PanelOperador token={token} horometroActual={publico.horometro} />
        </>
      )}

      {fase === "mecanico" && (
        <>
          <PanelMecanico token={token} eq={publico} onGuardado={cargarPublico} />
        </>
      )}

      <div style={{ ...tarjeta, marginTop: 24 }}>
        <ContactoSoporte equipo={[titulo, subtitulo].filter(Boolean).join(" · ")} equipoCorto={subtitulo || titulo} />
      </div>
    </div>
  );
}

// Ficha de un colaborador (se abre al tocar su nombre en la lista de Colaboradores):
// datos y tipo de empleado, expediente, usuario del QR, NIP (contraseña), máquina y obra, y su gafete.
import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import logo from "../../assets/logo.png";
import { generarGafete } from "../../utils/generarGafete";
import { NIP_GENERAL_QR, sugerirUsuario, errorUsuarioQR, tipoDe, ROLES, rolDe } from "../../utils/operadoresQR";
import { descargarFichaPDF } from "../../utils/fichaPersonal";
import { estadoDocs, tipoNominaDe } from "../../utils/expedientePersonal";
import { fFecha } from "./estilosAdmin";
import DeleteButton from "../../components/DeleteButton";

const ROJO = "#a32020";
const etq = { fontSize: 11, fontWeight: 800, color: "#777", letterSpacing: 0.5, display: "block", marginBottom: 4 };
const campo = { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "2px solid #111", borderRadius: 0, fontSize: 14, fontFamily: "inherit", background: "#fff" };
const seccion = { border: "2px solid #111", marginBottom: 12 };
const tituloSeccion = { margin: 0, padding: "7px 12px", background: "#111", color: "#fff", fontSize: 13, letterSpacing: ".03em" };
const cuerpo = { padding: "12px" };
const btn = { padding: "7px 14px", fontSize: 13.5, minHeight: 0 };

// puestos que se ofrecen al escribir (se puede escribir cualquier otro)
const PUESTOS = ["Operador", "Operador de Maquinaria", "Técnico", "Auxiliar Técnico", "Ayudante General", "Soldador", "Chofer", "Almacenista", "Supervisor", "Administrativo"];

const PREFIJO_GAFETE = { operador: "OP", tecnico: "TEC", administrativo: "ADM", otro: "COL" };

const nombreEquipo = (d = {}) => [d.tipo, d.marca, d.modelo].filter(Boolean).join(" ") || "Equipo sin nombre";

export default function FichaColaborador({ c, colaboradores, guardarColaboradores, nipPropio, onNipCambiado, onVolver,
  esAdmin, persona, onAbrirExpediente, onResponsiva, onEnviarFicha, onEliminarExpediente, onTipoCambiado }) {
  // --- datos y tipo de empleado
  const [datos, setDatos] = useState({ nombre: c.nombre || "", puesto: c.puesto || "" });
  const [msgDatos, setMsgDatos] = useState(null);
  const tipo = tipoDe(c);
  const rol = rolDe(c);
  const esOp = rol === "operador";

  // --- usuario del QR
  const tieneUsuario = c.esOperador === true && !!(c.usuarioQR || "").trim();
  const [usuario, setUsuario] = useState(() => (c.usuarioQR || "").trim() || sugerirUsuario(c.nombre));
  const [editandoUsuario, setEditandoUsuario] = useState(!tieneUsuario);
  const [msgUsuario, setMsgUsuario] = useState(null); // { ok, texto }

  // --- NIP
  const [nip, setNip] = useState("");
  const [msgNip, setMsgNip] = useState(null);
  const [guardandoNip, setGuardandoNip] = useState(false);

  // --- máquina y obra
  const [equipos, setEquipos] = useState(null);
  const [asig, setAsig] = useState(() => ({ equipoId: "", cliente: "", obra: "", ubicacion: "", supervisor: "", ...(c.asignacionQR || {}) }));
  const [msgAsig, setMsgAsig] = useState(null);
  const [guardandoAsig, setGuardandoAsig] = useState(false);

  useEffect(() => {
    let vivo = true;
    supabase.from("equipos_internos").select("id, data").then(({ data }) => {
      if (!vivo) return;
      setEquipos((data || []).filter((e) => e.data && (!e.data.baja || e.id === c.asignacionQR?.equipoId))
        .map((e) => ({ id: e.id, ...e.data })).sort((a, b) => nombreEquipo(a).localeCompare(nombreEquipo(b))));
    });
    return () => { vivo = false; };
  }, [c.id, c.asignacionQR?.equipoId]);

  const actualizar = (cambios) => guardarColaboradores(colaboradores.map((x) => (x.id === c.id ? { ...x, ...cambios } : x)));

  async function guardarDatos() {
    const nombre = datos.nombre.trim();
    if (!nombre) { setMsgDatos({ ok: false, texto: "El nombre no puede quedar vacío." }); return; }
    await actualizar({ nombre, puesto: datos.puesto.trim() });
    setMsgDatos({ ok: true, texto: "Datos guardados." });
  }

  async function cambiarTipo(nuevo) {
    if (nuevo === tipo) return;
    await actualizar({ tipo: nuevo });
    onTipoCambiado?.(c, nuevo);
    setMsgDatos({ ok: true, texto: nuevo === "oficina" ? "Ahora es de Oficina: aparece en la lista Quincenal." : "Ahora es Operativo: aparece en la lista Semanal." });
  }

  async function cambiarRol(nuevo) {
    if (nuevo === c.rol) return;
    await actualizar({ rol: nuevo });
    setMsgDatos({ ok: true, texto: nuevo === "operador" ? "Ahora es Operador: lleva máquina y firma carta responsiva." : "Listo: sin máquina ni carta responsiva." });
  }

  async function guardarUsuario() {
    const u = usuario.trim().toLowerCase();
    const err = errorUsuarioQR(u, c.id, colaboradores);
    if (err) { setMsgUsuario({ ok: false, texto: err }); return; }
    await actualizar({ esOperador: true, usuarioQR: u });
    setUsuario(u);
    setEditandoUsuario(false);
    setMsgUsuario({ ok: true, texto: tieneUsuario ? "Usuario cambiado." : "Usuario creado. Ya puede marcar su asistencia (app, bot o QR)." });
  }

  async function quitarUsuario() {
    if (!window.confirm(`${c.nombre} ya no podrá marcar su asistencia con usuario. ¿Quitar su usuario?`)) return;
    await actualizar({ esOperador: false, usuarioQR: "" });
    setEditandoUsuario(true);
    setUsuario(sugerirUsuario(c.nombre));
    setMsgUsuario({ ok: true, texto: "Usuario quitado." });
  }

  async function guardarNip(valor) {
    if (valor && !/^[0-9]{4}$/.test(valor)) { setMsgNip({ ok: false, texto: "El NIP debe ser de 4 números." }); return; }
    setGuardandoNip(true); setMsgNip(null);
    const { data, error } = await supabase.rpc("asignar_nip_operador", { p_colaborador: c.id, p_nip: valor });
    setGuardandoNip(false);
    if (error || !data?.ok) { setMsgNip({ ok: false, texto: data?.error || "No se pudo guardar el NIP. Intenta de nuevo." }); return; }
    setNip("");
    onNipCambiado?.(c.id, !!valor);
    setMsgNip({ ok: true, texto: valor ? "NIP guardado. Desde ahora entra con ese NIP." : `Listo: vuelve a entrar con el NIP general (${NIP_GENERAL_QR}).` });
  }

  async function guardarAsignacion() {
    setGuardandoAsig(true); setMsgAsig(null);
    // quien no es operador no lleva máquina
    const limpio = Object.fromEntries(Object.entries(esOp ? asig : { ...asig, equipoId: "" }).filter(([k]) => k !== "asignadoEn").map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v));
    const asignacionQR = Object.keys(limpio).length ? { ...(c.asignacionQR || {}), ...limpio, asignadoEn: new Date().toLocaleString("es-MX") } : undefined;
    // lo que se borró en el formulario también se borra de la asignación
    if (asignacionQR) for (const k of ["equipoId", "cliente", "obra", "ubicacion", "supervisor"]) if (!limpio[k]) delete asignacionQR[k];
    await actualizar({ asignacionQR });
    setGuardandoAsig(false);
    setMsgAsig({ ok: true, texto: esOp ? "Máquina y obra guardadas." : "Obra guardada." });
  }

  // número de empleado del gafete por rol: OP1, OP2… (operadores), TEC1… (técnicos), ADM1…, COL1…
  // Se asigna la primera vez que se genera su gafete y se queda guardado (no cambia si alguien se va).
  const prefijo = PREFIJO_GAFETE[rol] || "COL";
  const numeroGafete = () => {
    if (new RegExp("^" + prefijo + "\\d+$").test(c.numGafete || "")) return c.numGafete;
    const usados = colaboradores.map((x) => new RegExp("^" + prefijo + "(\\d+)$").exec(x.numGafete || "")).filter(Boolean).map((m) => +m[1]);
    return prefijo + ((usados.length ? Math.max(...usados) : 0) + 1);
  };

  function gafete() {
    const datos = persona || { nombre: c.nombre, puesto: c.puesto };
    const acceso = tieneUsuario ? { usuario: c.usuarioQR.trim().toLowerCase(), nip: nipPropio ? "" : NIP_GENERAL_QR } : null;
    const num = numeroGafete();
    // primero se abre (si se espera a guardar, el navegador bloquea la ventana) y luego se guarda el número
    generarGafete({ ...datos, id: num, nombre: datos.nombre || c.nombre, puesto: datos.puesto || c.puesto }, new URL(logo, window.location.href).href, acceso);
    if (num !== c.numGafete) actualizar({ numGafete: num });
  }

  const equipo = equipos?.find((e) => e.id === asig.equipoId);
  const sinGuardar = ["equipoId", "cliente", "obra", "ubicacion", "supervisor"]
    .some((k) => (k === "equipoId" && !esOp ? false : String(asig[k] || "").trim() !== String(c.asignacionQR?.[k] || "").trim()));
  const aviso = (m) => m && <p style={{ margin: "8px 0 0", fontSize: 13, fontWeight: 700, color: m.ok ? "#1f8b4c" : ROJO }}>{m.texto}</p>;

  return (
    <div>
      <button type="button" onClick={() => { if (sinGuardar && !window.confirm("No guardaste la máquina y obra. ¿Salir sin guardar?")) return; onVolver(); }} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, fontWeight: 800, fontSize: 13.5, marginBottom: 10, fontFamily: "inherit" }}>
        ← Volver a la lista
      </button>
      <h3 style={{ margin: "0 0 2px" }}>{c.nombre}</h3>
      <p style={{ margin: "0 0 14px", color: "#888", fontSize: 13.5 }}>{c.puesto || "Sin puesto"} · {ROLES.find(([v]) => v === rol)[1]} · {tipo === "oficina" ? "Oficina (quincenal)" : "Operativo (semanal)"}{c.baja ? " · DADO DE BAJA" : ""}</p>

      {/* DATOS Y TIPO */}
      <section style={seccion}>
        <h4 style={tituloSeccion}>DATOS Y TIPO DE EMPLEADO</h4>
        <div style={cuerpo}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={etq}>NOMBRE COMPLETO<input style={{ ...campo, marginTop: 4 }} value={datos.nombre} onChange={(e) => setDatos((d) => ({ ...d, nombre: e.target.value }))} /></label>
            <label style={etq}>PUESTO (escríbelo o elige uno)<input style={{ ...campo, marginTop: 4 }} list="puestos-ficha" value={datos.puesto} onChange={(e) => setDatos((d) => ({ ...d, puesto: e.target.value }))} /></label>
            <datalist id="puestos-ficha">{PUESTOS.map((p) => <option key={p} value={p} />)}</datalist>
          </div>
          {(datos.nombre.trim() !== (c.nombre || "") || datos.puesto.trim() !== (c.puesto || "")) && (
            <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="btn-sys btn-excel" style={btn} onClick={guardarDatos}>Guardar nombre y puesto</button>
            </div>
          )}
          <span style={{ ...etq, marginTop: 20, marginBottom: 10 }}>ROL {!c.rol && <span style={{ fontWeight: 600, color: "#b26a00" }}>· sugerido, tócalo para confirmarlo</span>}</span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {ROLES.map(([v, t]) => (
              <button key={v} type="button" className={"btn-sys" + (rol === v && c.rol ? " btn-activo" : "")} style={{ ...btn, outline: rol === v && !c.rol ? "2px dashed #b26a00" : "none" }} onClick={() => cambiarRol(v)}>
                {rol === v && c.rol ? "✓ " : ""}{t}
              </button>
            ))}
          </div>
          <p style={{ margin: "10px 0 0", fontSize: 12, color: "#888" }}>Solo los operadores llevan máquina y firman carta responsiva.</p>
          {esOp && (
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginTop: 16, fontSize: 13.5, lineHeight: 1.45, cursor: "pointer" }}>
              <input type="checkbox" checked={c.horarioLibre === true} onChange={(e) => actualizar({ horarioLibre: e.target.checked })} style={{ marginTop: 3, width: 17, height: 17 }} />
              <span><b>Horario libre</b> (horario variable): registra su entrada a cualquier hora, sin el límite de las 8:15 a. m. Si no está marcado, después de las 8:15 a. m. tiene que pedir acceso a soporte.</span>
            </label>
          )}
          <span style={{ ...etq, marginTop: 22, marginBottom: 10 }}>TIPO DE EMPLEADO</span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {[["operativo", "Operativo · semanal"], ["oficina", "Oficina · quincenal"]].map(([v, t]) => (
              <button key={v} type="button" className={"btn-sys" + (tipo === v ? " btn-activo" : "")} style={btn} onClick={() => cambiarTipo(v)}>
                {tipo === v ? "✓ " : ""}{t}
              </button>
            ))}
          </div>
          {aviso(msgDatos)}
        </div>
      </section>

      {/* EXPEDIENTE (solo administradores: información confidencial) */}
      {esAdmin && <Expediente persona={persona} c={c} esOp={esOp} onAbrir={onAbrirExpediente} onResponsiva={onResponsiva} onEnviarFicha={onEnviarFicha} onEliminar={onEliminarExpediente} />}

      {/* USUARIO DEL QR */}
      <section style={seccion}>
        <h4 style={tituloSeccion}>USUARIO (CUENTA PARA MARCAR ASISTENCIA)</h4>
        <div style={cuerpo}>
          {editandoUsuario ? (
            <>
              <label style={etq}>{tieneUsuario ? "NUEVO USUARIO" : "NO TIENE USUARIO · CREAR UNO"}</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input style={{ ...campo, flex: "1 1 180px", width: "auto" }} value={usuario} maxLength={20} onChange={(e) => setUsuario(e.target.value)} placeholder="ej. darwin" />
                <button type="button" className="btn-sys btn-excel" style={btn} onClick={guardarUsuario}>{tieneUsuario ? "Guardar" : "Crear usuario"}</button>
                {tieneUsuario && <button type="button" className="btn-sys" style={btn} onClick={() => { setEditandoUsuario(false); setUsuario(c.usuarioQR); setMsgUsuario(null); }}>Cancelar</button>}
              </div>
            </>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "Consolas, 'Courier New', monospace", fontWeight: 800, fontSize: 17, border: "2px solid #111", padding: "3px 10px", background: "#fff7d6" }}>{c.usuarioQR}</span>
              <button type="button" className="btn-sys" style={btn} onClick={() => { setEditandoUsuario(true); setMsgUsuario(null); }}>Cambiar</button>
              <button type="button" onClick={quitarUsuario} style={{ background: "none", border: "none", color: ROJO, fontWeight: 700, cursor: "pointer", fontSize: 13, fontFamily: "inherit" }}>Quitar usuario</button>
            </div>
          )}
          {aviso(msgUsuario)}
        </div>
      </section>

      {/* NIP */}
      <section style={seccion}>
        <h4 style={tituloSeccion}>CONTRASEÑA (NIP DE 4 NÚMEROS)</h4>
        <div style={cuerpo}>
          <p style={{ margin: "0 0 10px", fontSize: 13.5 }}>
            {nipPropio
              ? <>Tiene <b>NIP propio</b> (va cifrado, no se puede ver).</>
              : <>Entra con el <b>NIP general: {NIP_GENERAL_QR}</b>.</>}
            {!tieneUsuario && <span style={{ color: "#999" }}> · Primero créale su usuario.</span>}
          </p>
          <label style={etq}>{nipPropio ? "RESTABLECER: NUEVO NIP" : "CREARLE UN NIP PROPIO"}</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input style={{ ...campo, flex: "0 1 140px", width: "auto", letterSpacing: 4, fontWeight: 800 }} inputMode="numeric" maxLength={4} placeholder="0000"
              value={nip} onChange={(e) => setNip(e.target.value.replace(/\D/g, "").slice(0, 4))} />
            <button type="button" className="btn-sys btn-excel" style={{ ...btn, opacity: guardandoNip || nip.length !== 4 ? 0.6 : 1 }} disabled={guardandoNip || nip.length !== 4} onClick={() => guardarNip(nip)}>
              {guardandoNip ? "Guardando…" : "Guardar NIP"}
            </button>
            {nipPropio && (
              <button type="button" className="btn-sys" style={btn} disabled={guardandoNip} onClick={() => guardarNip("")}>Volver al NIP general</button>
            )}
          </div>
          {aviso(msgNip)}
        </div>
      </section>

      {/* MÁQUINA (solo operadores) Y OBRA */}
      <section style={seccion}>
        <h4 style={tituloSeccion}>{esOp ? "MÁQUINA Y OBRA" : "OBRA"}</h4>
        <div style={cuerpo}>
          {esOp && <>
          <label style={etq}>MÁQUINA</label>
          <select style={campo} value={asig.equipoId || ""} onChange={(e) => setAsig((a) => ({ ...a, equipoId: e.target.value }))} disabled={!equipos}>
            <option value="">{equipos ? "Sin máquina asignada (la del QR que escanee)" : "Cargando máquinas…"}</option>
            {(equipos || []).map((e) => <option key={e.id} value={e.id}>{nombreEquipo(e)}{e.serie ? " · " + e.serie : ""}</option>)}
          </select>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "10px 0" }}>
            <div><span style={etq}>MODELO</span><div style={{ ...campo, border: "2px solid #e3e3e3", background: "#fafafa", minHeight: 40 }}>{equipo ? [equipo.marca, equipo.modelo].filter(Boolean).join(" ") || "—" : "—"}</div></div>
            <div><span style={etq}>SERIE</span><div style={{ ...campo, border: "2px solid #e3e3e3", background: "#fafafa", minHeight: 40 }}>{equipo?.serie || "—"}</div></div>
          </div>
          </>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={etq}>CLIENTE<input style={{ ...campo, marginTop: 4 }} maxLength={120} value={asig.cliente || ""} onChange={(e) => setAsig((a) => ({ ...a, cliente: e.target.value }))} /></label>
            <label style={etq}>OBRA<input style={{ ...campo, marginTop: 4 }} maxLength={150} value={asig.obra || ""} onChange={(e) => setAsig((a) => ({ ...a, obra: e.target.value }))} /></label>
            <label style={etq}>UBICACIÓN DE LA OBRA<input style={{ ...campo, marginTop: 4 }} maxLength={200} value={asig.ubicacion || ""} onChange={(e) => setAsig((a) => ({ ...a, ubicacion: e.target.value }))} /></label>
            <label style={etq}>NOMBRE DEL SUPERVISOR<input style={{ ...campo, marginTop: 4 }} maxLength={120} placeholder="Quien lo recibe en la obra" value={asig.supervisor || ""} onChange={(e) => setAsig((a) => ({ ...a, supervisor: e.target.value }))} /></label>
          </div>
          <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {sinGuardar && !guardandoAsig && <span style={{ fontSize: 13, fontWeight: 800, color: ROJO }}>⚠ Cambios sin guardar</span>}
            <button type="button" className="btn-sys btn-excel" style={{ ...btn, opacity: guardandoAsig ? 0.6 : 1 }} disabled={guardandoAsig} onClick={guardarAsignacion}>
              {guardandoAsig ? "Guardando…" : esOp ? "Guardar máquina y obra" : "Guardar obra"}
            </button>
          </div>
          {aviso(msgAsig)}
        </div>
      </section>

      {/* GAFETE */}
      <section style={{ ...seccion, marginBottom: 0 }}>
        <h4 style={tituloSeccion}>GAFETE</h4>
        <div style={{ ...cuerpo, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button type="button" className="btn-sys btn-pdf" style={btn} onClick={gafete}>Generar gafete</button>
          <span style={{ fontSize: 13, fontWeight: 800, border: "1.5px solid #8F1D2C", color: "#8F1D2C", padding: "3px 10px", letterSpacing: 0.5 }}
            title={c.numGafete ? "Número de empleado del gafete" : "Se le asigna al generar su gafete"}>
            {numeroGafete()}{!c.numGafete || !c.numGafete.startsWith(prefijo) ? " (nuevo)" : ""}
          </span>
          <span style={{ fontSize: 12.5, color: "#888" }}>
            {persona ? "Con los datos de su expediente" : "Sin expediente en Documentos de personal: sale con nombre y puesto"}
            {tieneUsuario ? " · incluye su usuario del QR" : ""}.
          </span>
        </div>
      </section>
    </div>
  );
}

// Expediente: avance de documentos, licencia y acciones (editar, ficha PDF, responsiva, enviar ficha)
function Expediente({ persona, c, esOp, onAbrir, onResponsiva, onEnviarFicha, onEliminar }) {
  const logoUrl = () => new URL(logo, window.location.href).href;
  if (!persona) {
    return (
      <section style={seccion}>
        <h4 style={tituloSeccion}>EXPEDIENTE</h4>
        <div style={{ ...cuerpo, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5, color: "#888" }}>Todavía no tiene expediente (datos personales y documentos).</span>
          <button type="button" className="btn-sys btn-pdf" style={btn} onClick={onAbrir}>Crear expediente</button>
        </div>
      </section>
    );
  }
  const e = estadoDocs(persona);
  const pct = e.total ? Math.round((e.completos / e.total) * 100) : 100;
  const vence = persona.licenciaVence ? new Date(persona.licenciaVence + "T12:00:00") : null;
  const dias = vence ? Math.ceil((vence - new Date()) / 86400000) : null;
  return (
    <section style={seccion}>
      <h4 style={tituloSeccion}>EXPEDIENTE</h4>
      <div style={cuerpo}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
          <div style={{ width: 140, height: 8, background: "#eee" }}><div style={{ width: pct + "%", height: "100%", background: pct === 100 ? "#1f8b4c" : "var(--acento)" }} /></div>
          <span style={{ fontSize: 13, fontWeight: 700, color: e.faltan.length ? "#c62828" : "#1f8b4c" }}>
            {e.faltan.length ? `Faltan: ${e.faltan.slice(0, 3).map((d) => d.nombre).join(", ")}${e.faltan.length > 3 ? ` y ${e.faltan.length - 3} más` : ""}` : "✓ Expediente completo"}
          </span>
          {vence && (
            <span style={{ fontSize: 12, fontWeight: 700, padding: "2px 8px", border: "1px solid", color: dias < 0 ? "#c62828" : dias <= 60 ? "#856a00" : "#1f8b4c", background: dias < 0 ? "#fde8e8" : dias <= 60 ? "#fff9c4" : "#e8f5e9" }}>
              {dias < 0 ? "⚠ Licencia vencida" : dias <= 60 ? `⚠ Licencia vence en ${dias}d` : `✓ Lic. vence ${fFecha(persona.licenciaVence)}`}
            </span>
          )}
        </div>
        <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "#888" }}>Ingreso: {fFecha(persona.fechaIngreso) || "—"} · Nómina: {persona.tipoNomina || tipoNominaDe(tipoDe(c))}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn-sys btn-pdf" style={btn} onClick={onAbrir}>Ver / editar expediente</button>
          <button type="button" className="btn-sys" style={btn} onClick={() => descargarFichaPDF(persona, logoUrl(), "FICHA-" + persona.nombre.replace(/\s+/g, "-").toUpperCase())}>Ficha PDF</button>
          {esOp && <button type="button" className="btn-sys" style={btn} onClick={onResponsiva}>Responsiva</button>}
          <button type="button" className="btn-sys btn-azul-claro" style={btn} onClick={onEnviarFicha}>Enviar ficha</button>
          <span style={{ marginLeft: "auto" }}><DeleteButton size="sm" title="Eliminar el expediente y sus documentos" onConfirm={onEliminar} /></span>
        </div>
      </div>
    </section>
  );
}

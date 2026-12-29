// Ventana "Colaboradores" de Asistencias: la lista de todo el personal dividida por puesto y por tipo
// (Operativo = semanal, Oficina = quincenal). Al tocar un nombre se abre su ficha: datos, expediente,
// usuario y NIP del QR, máquina y obra, y gafete. Aquí vive todo lo que antes estaba en
// "Documentos de Personal Nuevo".
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabaseClient";
import logo from "../../assets/logo.png";
import { useAuth } from "../../contexts/AuthContext";
import { useListaCompartida } from "../../hooks/useSharedTable";
import { mismoNombre, tipoDe, esDeOperador } from "../../utils/operadoresQR";
import { BUCKET, MAX_MB, rutaUnica, estadoDocs, tipoNominaDe } from "../../utils/expedientePersonal";
import { descargarFichaPDF } from "../../utils/fichaPersonal";
import { hoyISO } from "./estilosAdmin";
import FichaColaborador from "./FichaColaborador";
import ExpedienteModal from "./ExpedienteEmpleado";
import CartaResponsivaModal from "../../components/CartaResponsivaModal";
import EnviarFichaModal from "../../components/EnviarFichaModal";
import { IconoManipulador } from "../../components/Icons";

const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
// "operador", "Operador " y "OPERADOR" son el mismo puesto
const clavePuesto = (p) => sinAcentos(p) || "~";
const bonito = (p) => { const t = String(p || "").trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Sin puesto"; };
const TIPOS = [["todos", "Todos"], ["operativo", "Operativo · semanal"], ["oficina", "Oficina · quincenal"]];
const nuevoId = () => String(Date.now());
const btnChico = { padding: "6px 12px", fontSize: 13, minHeight: 0 };

export default function ListaColaboradores({ colaboradores = [], guardarColaboradores, conNipPropio = [], onNipCambiado, onCerrar }) {
  const { isAdmin } = useAuth();
  const [personas, guardarPersonas] = useListaCompartida("personal");
  const [buscar, setBuscar] = useState("");
  const [verBajas, setVerBajas] = useState(false);
  const [filtro, setFiltro] = useState("todos");
  const [fichaId, setFichaId] = useState(null);
  // máquinas, para mostrar a un lado del nombre la que tiene asignada cada operador
  const [equipos, setEquipos] = useState({});
  useEffect(() => {
    let vivo = true;
    supabase.from("equipos_internos").select("id, data").then(({ data }) => {
      if (vivo) setEquipos(Object.fromEntries((data || []).map((e) => [e.id, e.data || {}])));
    });
    return () => { vivo = false; };
  }, []);
  // corta (marca y modelo) para que quepa en el renglón; completa al pasar el mouse
  const maquinaDe = (c, completa = false) => {
    const e = equipos[c.asignacionQR?.equipoId];
    if (!e) return "";
    // corta: marca, modelo y los 3 últimos dígitos de la serie (GENIE GTH-1056 · 544)
    const serie3 = String(e.serie || "").replace(/\s/g, "").slice(-3);
    return (completa ? [e.tipo, e.marca, e.modelo, e.serie && "· " + e.serie] : [e.marca, e.modelo, serie3 && "· " + serie3]).filter(Boolean).join(" ") || e.tipo || "Equipo sin nombre";
  };
  const [expediente, setExpediente] = useState(null); // { persona, inicial, colabId }
  const [carta, setCarta] = useState(null); // { persona }
  const [enviarFicha, setEnviarFicha] = useState(null); // persona

  const personaDe = (c) => (c ? personas.find((p) => p.id === c.personalId) || personas.find((p) => mismoNombre(p.nombre, c.nombre)) || null : null);
  const colaboradorDe = (p) => colaboradores.find((c) => c.personalId === p.id || mismoNombre(c.nombre, p.nombre));

  const { grupos, activos, bajas, sinAsistencias } = useMemo(() => {
    const b = sinAcentos(buscar);
    const coincide = (c) => !b || sinAcentos(`${c.nombre} ${c.puesto} ${c.usuarioQR || ""}`).includes(b);
    const lista = colaboradores.filter(coincide).filter((c) => filtro === "todos" || tipoDe(c) === filtro);
    const activos = lista.filter((c) => !c.baja);
    const bajas = lista.filter((c) => c.baja).sort((x, y) => String(x.nombre).localeCompare(String(y.nombre)));
    const mapa = new Map();
    for (const c of activos) {
      const k = clavePuesto(c.puesto);
      if (!mapa.has(k)) mapa.set(k, { nombre: bonito(c.puesto), gente: [] });
      mapa.get(k).gente.push(c);
    }
    const grupos = [...mapa.entries()]
      .sort(([a], [b2]) => a.localeCompare(b2))
      .map(([, g]) => ({ ...g, gente: g.gente.sort((x, y) => String(x.nombre).localeCompare(String(y.nombre))) }));
    // expedientes de gente que todavía no está en la lista de asistencias
    const sinAsistencias = isAdmin
      ? personas.filter((p) => !colaboradores.some((c) => c.personalId === p.id || mismoNombre(c.nombre, p.nombre)))
        .filter((p) => !b || sinAcentos(`${p.nombre} ${p.puesto}`).includes(b))
        .filter((p) => filtro === "todos" || (p.tipoNomina === "Quincenal" ? "oficina" : "operativo") === filtro)
      : [];
    return { grupos, activos, bajas, sinAsistencias };
  }, [colaboradores, personas, buscar, filtro, isAdmin]);

  const total = colaboradores.filter((c) => !c.baja).length;
  const ficha = fichaId ? colaboradores.find((c) => c.id === fichaId) : null;
  const logoUrl = () => new URL(logo, window.location.href).href;

  // --- expediente
  const ligarExpediente = (colabId, registro) => {
    const c = colaboradores.find((x) => x.id === colabId);
    if (c && c.personalId !== registro.id) guardarColaboradores(colaboradores.map((x) => (x.id === colabId ? { ...x, personalId: registro.id } : x)));
  };
  const eliminarExpediente = async (p) => {
    const paths = Object.values(p.documentos || {}).flat().map((a) => a.path);
    await guardarPersonas(personas.filter((x) => x.id !== p.id));
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
  };
  const agregarAAsistencias = (p) => {
    if (colaboradorDe(p)) return;
    const nuevo = { id: nuevoId(), nombre: p.nombre.trim(), puesto: (p.puesto || "").trim(), baja: false, esOperador: false, usuarioQR: "", personalId: p.id, tipo: p.tipoNomina === "Quincenal" ? "oficina" : "operativo" };
    guardarColaboradores([...colaboradores, nuevo]);
    setFichaId(nuevo.id);
  };
  // el tipo de empleado también va en la nómina del expediente
  const tipoCambiado = (c, tipo) => {
    const p = personaDe(c);
    if (p && p.tipoNomina !== tipoNominaDe(tipo)) guardarPersonas(personas.map((x) => (x.id === p.id ? { ...x, tipoNomina: tipoNominaDe(tipo) } : x)));
  };

  // --- carta responsiva: solo operadores (tengan o no expediente). Con expediente trae CURP, INE y escaneos.
  const paraCarta = (c) => {
    const p = personaDe(c);
    return { ...(p || {}), id: p ? p.id : "col:" + c.id, nombre: c.nombre || p?.nombre || "", puesto: c.puesto || p?.puesto || "", sinExpediente: !p };
  };
  const operadoresCarta = colaboradores.filter((c) => !c.baja && esDeOperador(c))
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map(paraCarta);

  // --- carta responsiva: el escaneo firmado se sube al expediente
  const subirEscaneoCarta = async (personaId, archivo) => {
    if (!(archivo.type === "application/pdf" || archivo.type.startsWith("image/"))) return alert("Sube un PDF o una imagen.");
    if (archivo.size > MAX_MB * 1024 * 1024) return alert("El archivo pesa más de " + MAX_MB + " MB.");
    const path = rutaUnica(personaId, "responsiva", archivo.name);
    const { error } = await supabase.storage.from(BUCKET).upload(path, archivo, { contentType: archivo.type });
    if (error) return alert("No se pudo subir el archivo: " + error.message);
    try {
      await guardarPersonas(personas.map((p) => (p.id === personaId
        ? { ...p, documentos: { ...(p.documentos || {}), responsiva: [...(p.documentos?.responsiva || []), { path, nombre: archivo.name, fecha: hoyISO() }] } }
        : p)));
    } catch (e) {
      await supabase.storage.from(BUCKET).remove([path]);
      alert("No se pudo guardar en el expediente: " + (e.message || e));
    }
  };
  const abrirArchivoCarta = async (a) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(a.path, 3600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  };

  const fila = (c) => {
    const p = isAdmin ? personaDe(c) : null;
    const e = p ? estadoDocs(p) : null;
    return (
      <li key={c.id}>
        <button
          type="button"
          onClick={() => setFichaId(c.id)}
          style={{ width: "100%", display: "flex", alignItems: "center", gap: "10px", padding: "9px 12px", border: "none", borderTop: "1px solid #eee", background: "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit", flexWrap: "wrap" }}
        >
          <span style={{ fontWeight: 600, flex: "1 1 200px", textDecoration: c.baja ? "line-through" : "none", color: c.baja ? "#999" : "#111" }}>{c.nombre}</span>
          {c.baja && <span style={{ fontSize: 12, color: "#999" }}>{bonito(c.puesto)}</span>}
          {!c.baja && esDeOperador(c) && (maquinaDe(c)
            ? <span title={"Máquina asignada: " + maquinaDe(c, true) + (c.asignacionQR?.obra ? "\nObra: " + c.asignacionQR.obra : "")} className="cl-chip cl-maq" style={{ fontSize: 11.5, fontWeight: 700, padding: "1px 7px", border: "1.5px solid #1d4f91", color: "#1d4f91", background: "#eef4fc", display: "inline-flex", alignItems: "center", gap: 5 }}><IconoManipulador size={15} /> {maquinaDe(c)}</span>
            : Object.keys(equipos).length > 0 && <span title="Asígnale su máquina en su ficha" style={{ fontSize: 11.5, fontWeight: 700, color: "#c62828" }}>Sin máquina</span>)}
          <span className={"cl-chip " + (tipoDe(c) === "oficina" ? "cl-oficina" : "cl-operativo")} style={{ fontSize: 11, fontWeight: 800, padding: "1px 7px", border: "1.5px solid #111", background: tipoDe(c) === "oficina" ? "#e3f2fd" : "#f3f3f3" }}>
            {tipoDe(c) === "oficina" ? "OFICINA" : "OPERATIVO"}
          </span>
          {c.esOperador && (c.usuarioQR || "").trim() && (
            <span className="cl-chip cl-usuario" title="Su usuario para marcar asistencia (app, bot o QR)" style={{ fontSize: 11, fontWeight: 800, border: "1.5px solid #111", padding: "1px 7px", background: "#fff7d6" }}>Usuario · {c.usuarioQR}</span>
          )}
          {isAdmin && (
            <span className={"cl-exp " + (!e ? "no" : e.faltan.length ? "falta" : "ok")} style={{ fontSize: 11.5, fontWeight: 700, color: !e ? "#aaa" : e.faltan.length ? "#c62828" : "#1f8b4c" }}>
              {!e ? "Sin expediente" : e.faltan.length ? `Exp. ${e.completos}/${e.total}` : "✓ Expediente"}
            </span>
          )}
          <span style={{ color: "#999", fontWeight: 800 }}>›</span>
        </button>
      </li>
    );
  };

  return (
    <>
      <div
        onClick={onCerrar}
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}
      >
        <div
          role="dialog"
          aria-label="Colaboradores"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === "Escape" && !expediente && !carta && !enviarFicha) onCerrar(); }}
          style={{ background: "#fff", border: "2px solid #111", boxShadow: "6px 6px 0 #111", padding: "26px 28px", width: "100%", maxWidth: "820px", maxHeight: "92vh", display: "flex", flexDirection: "column" }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
            <h3 style={{ margin: 0 }}>Colaboradores <span style={{ color: "#888", fontWeight: 600 }}>· {total} activo{total === 1 ? "" : "s"}</span></h3>
            <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", lineHeight: 1 }}>✕</button>
          </div>

          {ficha ? (
            <div style={{ overflowY: "auto", flex: 1, paddingRight: 4 }}>
              <FichaColaborador
                key={ficha.id}
                c={ficha}
                colaboradores={colaboradores}
                guardarColaboradores={guardarColaboradores}
                nipPropio={conNipPropio.includes(ficha.id)}
                onNipCambiado={onNipCambiado}
                onVolver={() => setFichaId(null)}
                esAdmin={isAdmin}
                persona={isAdmin ? personaDe(ficha) : null}
                onAbrirExpediente={() => {
                  const p = personaDe(ficha);
                  setExpediente({ persona: p, colabId: ficha.id, inicial: { nombre: ficha.nombre, puesto: ficha.puesto || "", tipoNomina: tipoNominaDe(tipoDe(ficha)) } });
                }}
                onResponsiva={() => setCarta({ persona: paraCarta(ficha) })}
                onEnviarFicha={() => setEnviarFicha(personaDe(ficha))}
                onEliminarExpediente={() => { const p = personaDe(ficha); if (p) eliminarExpediente(p); }}
                onTipoCambiado={tipoCambiado}
              />
            </div>
          ) : (
            <>
              {isAdmin && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                  <button type="button" className="btn-sys" style={btnChico} onClick={() => descargarFichaPDF({}, logoUrl(), "FICHA-EMPLEADO-EN-BLANCO")}>Ficha en blanco (para que la llene el empleado)</button>
                  <button type="button" className="btn-sys btn-word" style={btnChico} onClick={() => setCarta({ persona: null })}>Carta responsiva de equipo</button>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {TIPOS.map(([v, t]) => (
                  <button key={v} type="button" className={"btn-sys" + (filtro === v ? " btn-activo" : "")} style={btnChico} onClick={() => setFiltro(v)}>{t}</button>
                ))}
              </div>
              <input
                autoFocus
                placeholder="Buscar por nombre, puesto o usuario…"
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                style={{ width: "100%", padding: "10px 12px", border: "2px solid #111", borderRadius: 0, fontSize: 14, marginBottom: 14, boxSizing: "border-box" }}
              />

              <div style={{ overflowY: "auto", flex: 1, paddingRight: 4 }}>
                {!activos.length && !bajas.length && !sinAsistencias.length && <p style={{ color: "#999", textAlign: "center", padding: "30px 0" }}>No hay colaboradores{buscar ? " con esa búsqueda" : ""}.</p>}

                {grupos.map((g) => (
                  <section key={g.nombre} style={{ border: "2px solid #111", marginBottom: 12 }}>
                    <h4 style={{ margin: 0, padding: "8px 12px", background: "#111", color: "#fff", display: "flex", justifyContent: "space-between", fontSize: 14, letterSpacing: ".02em" }}>
                      <span>{g.nombre}</span>
                      <span style={{ opacity: .75 }}>{g.gente.length}</span>
                    </h4>
                    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{g.gente.map(fila)}</ul>
                  </section>
                ))}

                {sinAsistencias.length > 0 && (
                  <section style={{ border: "2px solid #c9a400", marginBottom: 12 }}>
                    <h4 style={{ margin: 0, padding: "8px 12px", background: "#fff7d6", fontSize: 14, display: "flex", justifyContent: "space-between" }}>
                      <span>Con expediente, sin agregar a la lista de asistencia</span><span>{sinAsistencias.length}</span>
                    </h4>
                    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                      {sinAsistencias.map((p) => (
                        <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderTop: "1px solid #eee", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600, flex: "1 1 200px" }}>{p.nombre} <span style={{ color: "#999", fontWeight: 400, fontSize: 12.5 }}>· {p.puesto || "Sin puesto"}</span></span>
                          <button type="button" className="btn-sys" style={btnChico} onClick={() => setExpediente({ persona: p })}>Ver expediente</button>
                          <button type="button" className="btn-sys btn-excel" style={btnChico} onClick={() => agregarAAsistencias(p)}>Agregar a asistencias</button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {bajas.length > 0 && (
                  <section style={{ border: "2px dashed #bbb", marginTop: 6 }}>
                    <button
                      type="button"
                      onClick={() => setVerBajas((v) => !v)}
                      style={{ width: "100%", textAlign: "left", padding: "8px 12px", background: "#f5f5f5", border: "none", cursor: "pointer", fontWeight: 700, color: "#666", display: "flex", justifyContent: "space-between" }}
                    >
                      <span>{verBajas ? "▾" : "▸"} Dados de baja</span>
                      <span>{bajas.length}</span>
                    </button>
                    {verBajas && <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{bajas.map(fila)}</ul>}
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {expediente && (
        <ExpedienteModal
          persona={expediente.persona}
          inicial={expediente.inicial}
          personas={personas}
          guardarPersonas={guardarPersonas}
          onClose={() => setExpediente(null)}
          onGuardado={(registro) => { if (expediente.colabId) ligarExpediente(expediente.colabId, registro); }}
        />
      )}
      {carta && (
        <div style={{ position: "relative", zIndex: 3000 }}>
          <CartaResponsivaModal personas={operadoresCarta} persona={carta.persona} onClose={() => setCarta(null)} onSubirEscaneo={subirEscaneoCarta} onAbrirArchivo={abrirArchivoCarta} />
        </div>
      )}
      {enviarFicha && (
        <div style={{ position: "relative", zIndex: 3000 }}>
          <EnviarFichaModal persona={enviarFicha} logo={logoUrl()} onClose={() => setEnviarFicha(null)} />
        </div>
      )}
    </>
  );
}


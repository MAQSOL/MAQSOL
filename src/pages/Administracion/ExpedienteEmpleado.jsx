// Ventana del expediente de un empleado: datos personales, salud, familia, empleo y documentos.
// Antes vivía en "Documentos de Personal Nuevo"; ahora se abre desde la ficha del colaborador en Asistencias.
import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import logo from "../../assets/logo.png";
import { descargarFichaPDF, edadDe } from "../../utils/fichaPersonal";
import { S, hoyISO } from "./estilosAdmin";
import { IconoMas } from "../../components/Icons";
import CampoFecha from "../../components/CampoFecha";
import { BUCKET, MAX_MB, DOCUMENTOS, ESTADOS_CIVILES, SANGRE, PARENTESCOS_FAMILIA, EMPLEO, NUEVO, rutaUnica, estadoDocs } from "../../utils/expedientePersonal";

function Campo({ etiqueta, children }) {
  return (
    <div>
      <label style={S.label}>{etiqueta}</label>
      {children}
    </div>
  );
}

const chip = { background: "#f3f6f9", borderRadius: 14, padding: "3px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 };
const chipX = { border: "none", background: "transparent", color: "#c62828", cursor: "pointer", fontSize: 12, padding: 0 };

// persona: el expediente a editar, o null para uno nuevo (inicial: { nombre, puesto, tipoNomina } para prellenarlo)
export default function ExpedienteModal({ persona = null, inicial = {}, personas, guardarPersonas, onClose, onGuardado }) {
  const [form, setForm] = useState(() => {
    if (persona) {
      const empleos = [...(persona.empleos || [])];
      while (empleos.length < 2) empleos.push({ ...EMPLEO });
      return { ...NUEVO, ...persona, empleos, hijos: persona.hijos || [], documentos: persona.documentos || {}, noAplica: persona.noAplica || {} };
    }
    return { ...NUEVO, id: "PN-" + Date.now(), fechaIngreso: hoyISO(), empleos: [{ ...EMPLEO }, { ...EMPLEO }], ...inicial };
  });
  const [nuevos, setNuevos] = useState({});
  const [quitar, setQuitar] = useState([]);
  const [urls, setUrls] = useState({});
  const [guardando, setGuardando] = useState(false);

  const llave = [...new Set(Object.values(form.documentos || {}).flat().map((a) => a.path))].sort().join("|");
  useEffect(() => {
    const faltan = llave.split("|").filter((p) => p && !urls[p]);
    if (!faltan.length) return;
    let vivo = true;
    supabase.storage.from(BUCKET).createSignedUrls(faltan, 3600).then(({ data }) => {
      if (!vivo || !data) return;
      setUrls((u) => {
        const n = { ...u };
        data.forEach((d) => { if (d.signedUrl) n[d.path] = d.signedUrl; });
        return n;
      });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);

  const logoUrl = () => new URL(logo, window.location.href).href;
  const cerrar = () => onClose();
  const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const setHijo = (i, campo, valor) =>
    setForm((f) => ({ ...f, hijos: f.hijos.map((h, k) => (k === i ? { ...h, [campo]: valor } : h)) }));

  const agregarArchivos = (clave, archivos) => {
    const lista = Array.from(archivos);
    const validos = lista.filter((a) => {
      if (!(a.type === "application/pdf" || a.type.startsWith("image/"))) {
        alert(`"${a.name}" no es PDF ni imagen; se omitió.`);
        return false;
      }
      if (a.size > MAX_MB * 1024 * 1024) {
        alert(`"${a.name}" pesa más de ${MAX_MB} MB; se omitió.`);
        return false;
      }
      return true;
    });
    setNuevos((n) => ({ ...n, [clave]: [...(n[clave] || []), ...validos.map((file) => ({ id: Math.random().toString(36).slice(2), file }))] }));
  };

  const quitarNuevo = (clave, id) => setNuevos((n) => ({ ...n, [clave]: (n[clave] || []).filter((x) => x.id !== id) }));
  const quitarGuardado = (clave, path) => {
    setForm((f) => ({ ...f, documentos: { ...f.documentos, [clave]: (f.documentos[clave] || []).filter((a) => a.path !== path) } }));
    setQuitar((q) => [...q, path]);
  };

  const guardarForm = async () => {
    if (!form.nombre.trim()) return alert("Escribe el nombre del empleado.");
    setGuardando(true);
    const subidos = [];
    try {
      const documentos = { ...form.documentos };
      for (const clave of Object.keys(nuevos)) {
        for (const nf of nuevos[clave]) {
          const path = rutaUnica(form.id, clave, nf.file.name);
          const { error } = await supabase.storage.from(BUCKET).upload(path, nf.file, { contentType: nf.file.type });
          if (error) throw error;
          subidos.push(path);
          documentos[clave] = [...(documentos[clave] || []), { path, nombre: nf.file.name, fecha: hoyISO() }];
        }
      }
      const registro = { ...form, documentos };
      const existe = personas.some((p) => p.id === form.id);
      await guardarPersonas(existe ? personas.map((p) => (p.id === form.id ? registro : p)) : [...personas, registro]);
      if (quitar.length) await supabase.storage.from(BUCKET).remove(quitar);
      setNuevos({});
      setQuitar([]);
      onGuardado?.(registro, !existe);
      onClose();
    } catch (e) {
      if (subidos.length) await supabase.storage.from(BUCKET).remove(subidos);
      alert("No se pudo guardar: " + (e.message || e));
    } finally {
      setGuardando(false);
    }
  };

  const estadoForm = estadoDocs(form, nuevos, quitar);

  return (
        <div style={{ ...S.modalBg, zIndex: 3000 }} onClick={() => !guardando && cerrar()}>
          <div style={{ ...S.modal, maxWidth: 960 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 4px" }}>
              {personas.some((p) => p.id === form.id) ? "Expediente del empleado" : "Nuevo empleado"}
            </h2>
            <p style={{ color: "#888", fontSize: 13, margin: "0 0 16px" }}>
              Captura lo que ya tengas; puedes volver a completarlo después.
            </p>

            <h3 style={S.h3}>Datos personales</h3>
            <div style={S.grid3}>
              <Campo etiqueta="NOMBRE COMPLETO"><input style={S.input} value={form.nombre} onChange={(e) => set("nombre", e.target.value)} /></Campo>
              <Campo etiqueta="PUESTO"><input style={S.input} value={form.puesto} onChange={(e) => set("puesto", e.target.value)} /></Campo>
              <Campo etiqueta="FECHA DE INGRESO"><CampoFecha  style={S.input} value={form.fechaIngreso} onChange={(e) => set("fechaIngreso", e.target.value)} /></Campo>
            </div>
            <div style={S.grid3}>
              <Campo etiqueta={`FECHA DE NACIMIENTO${form.fechaNacimiento ? ` (${edadDe(form.fechaNacimiento)} años)` : ""}`}>
                <CampoFecha  style={S.input} value={form.fechaNacimiento} onChange={(e) => set("fechaNacimiento", e.target.value)} />
              </Campo>
              <Campo etiqueta="LUGAR DE NACIMIENTO"><input style={S.input} value={form.lugarNacimiento} onChange={(e) => set("lugarNacimiento", e.target.value)} /></Campo>
              <Campo etiqueta="ESTADO CIVIL">
                <select style={S.input} value={form.estadoCivil} onChange={(e) => set("estadoCivil", e.target.value)}>
                  <option value="">—</option>
                  {ESTADOS_CIVILES.map((x) => <option key={x}>{x}</option>)}
                </select>
              </Campo>
            </div>
            <div style={S.grid3}>
              <Campo etiqueta="CURP"><input style={S.input} value={form.curp} onChange={(e) => set("curp", e.target.value.toUpperCase())} /></Campo>
              <Campo etiqueta="RFC"><input style={S.input} value={form.rfc} onChange={(e) => set("rfc", e.target.value.toUpperCase())} /></Campo>
              <Campo etiqueta="NO. SEGURO SOCIAL (IMSS)"><input style={S.input} value={form.nss} onChange={(e) => set("nss", e.target.value)} /></Campo>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 16, marginBottom: 14 }}>
              <Campo etiqueta="INE (CLAVE O NÚMERO)"><input style={S.input} value={form.ine} onChange={(e) => set("ine", e.target.value)} /></Campo>
              <Campo etiqueta="LICENCIA DE CONDUCIR (NO.)"><input style={S.input} value={form.licencia} onChange={(e) => set("licencia", e.target.value)} /></Campo>
              <Campo etiqueta="VENCIMIENTO DE LICENCIA"><CampoFecha style={S.input} value={form.licenciaVence} onChange={(e) => set("licenciaVence", e.target.value)} /></Campo>
              <Campo etiqueta="ESCOLARIDAD"><input style={S.input} value={form.escolaridad} onChange={(e) => set("escolaridad", e.target.value)} /></Campo>
            </div>
            <div style={{ marginBottom: 14 }}>
              <Campo etiqueta="DOMICILIO"><input style={S.input} value={form.domicilio} onChange={(e) => set("domicilio", e.target.value)} /></Campo>
            </div>
            <div style={S.grid2}>
              <Campo etiqueta="TELÉFONO"><input style={S.input} value={form.telefono} onChange={(e) => set("telefono", e.target.value)} /></Campo>
              <Campo etiqueta="CORREO"><input style={S.input} value={form.correo} onChange={(e) => set("correo", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>Salud</h3>
            <div style={S.grid3}>
              <Campo etiqueta="TIPO DE SANGRE">
                <select style={S.input} value={form.tipoSangre} onChange={(e) => set("tipoSangre", e.target.value)}>
                  <option value="">—</option>
                  {SANGRE.map((x) => <option key={x}>{x}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="ALERGIAS"><input style={S.input} value={form.alergias} onChange={(e) => set("alergias", e.target.value)} placeholder="Ninguna, o especificar" /></Campo>
              <Campo etiqueta="PADECIMIENTOS / MEDICAMENTOS"><input style={S.input} value={form.condicionesMedicas} onChange={(e) => set("condicionesMedicas", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>Familia</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr 1.4fr", gap: 14, marginBottom: 14, alignItems: "end" }}>
              <Campo etiqueta="PARENTESCO">
                <select style={S.input} value={form.familiarParentesco || "Cónyuge / Pareja"} onChange={(e) => set("familiarParentesco", e.target.value)}>
                  {PARENTESCOS_FAMILIA.map((x) => <option key={x}>{x}</option>)}
                </select>
              </Campo>
              <Campo etiqueta={`NOMBRE (${(form.familiarParentesco || "Cónyuge / Pareja").toUpperCase()})`}><input style={S.input} value={form.conyugeNombre} onChange={(e) => set("conyugeNombre", e.target.value)} /></Campo>
              <Campo etiqueta="TELÉFONO"><input style={S.input} value={form.conyugeTelefono} onChange={(e) => set("conyugeTelefono", e.target.value)} /></Campo>
            </div>
            <label style={S.label}>HIJOS ({form.hijos.length})</label>
            {form.hijos.map((h, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1fr auto", gap: 10, marginBottom: 8 }}>
                <input style={S.input} placeholder="Nombre del hijo(a)" value={h.nombre} onChange={(e) => setHijo(i, "nombre", e.target.value)} />
                <CampoFecha  style={S.input} value={h.fechaNacimiento || ""} onChange={(e) => setHijo(i, "fechaNacimiento", e.target.value)} />
                <button type="button" className="btn-sys" style={{ ...S.btnGris, padding: "8px 12px" }} onClick={() => setForm((f) => ({ ...f, hijos: f.hijos.filter((_, k) => k !== i) }))}>✕</button>
              </div>
            ))}
            <button type="button" className="btn-sys" style={{ ...S.btnGris, marginBottom: 14 }} onClick={() => setForm((f) => ({ ...f, hijos: [...f.hijos, { nombre: "", fechaNacimiento: "" }] }))}><IconoMas />Agregar hijo(a)</button>
            <div style={S.grid3}>
              <Campo etiqueta="BENEFICIARIO"><input style={S.input} value={form.beneficiarioNombre} onChange={(e) => set("beneficiarioNombre", e.target.value)} /></Campo>
              <Campo etiqueta="PARENTESCO"><input style={S.input} value={form.beneficiarioParentesco} onChange={(e) => set("beneficiarioParentesco", e.target.value)} /></Campo>
              <Campo etiqueta="TELÉFONO DEL BENEFICIARIO"><input style={S.input} value={form.beneficiarioTelefono} onChange={(e) => set("beneficiarioTelefono", e.target.value)} /></Campo>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 14, marginBottom: 14, alignItems: "end" }}>
              <Campo etiqueta="CORREO DEL BENEFICIARIO"><input style={S.input} type="email" value={form.beneficiarioCorreo || ""} onChange={(e) => set("beneficiarioCorreo", e.target.value)} /></Campo>
              <Campo etiqueta="DIRECCIÓN DEL BENEFICIARIO"><input style={S.input} value={form.beneficiarioDireccion || ""} onChange={(e) => set("beneficiarioDireccion", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>Contacto de emergencia (aparte del familiar)</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 14, alignItems: "end" }}>
              <Campo etiqueta="NOMBRE"><input style={S.input} value={form.emergenciaNombre} onChange={(e) => set("emergenciaNombre", e.target.value)} /></Campo>
              <Campo etiqueta="PARENTESCO"><input style={S.input} value={form.emergenciaParentesco} onChange={(e) => set("emergenciaParentesco", e.target.value)} /></Campo>
              <Campo etiqueta="TELÉFONO"><input style={S.input} value={form.emergenciaTelefono} onChange={(e) => set("emergenciaTelefono", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>Contacto de emergencia 2</h3>
            <label className="chk-sys" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, marginBottom: 12, cursor: "pointer" }}>
              <input type="checkbox" checked={!!form.sinContacto2} onChange={(e) => set("sinContacto2", e.target.checked)} />
              <span className="checkmark"></span>
              No hay contacto 2 (solo uno)
            </label>
            {!form.sinContacto2 && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14, marginBottom: 14, alignItems: "end" }}>
                <Campo etiqueta="NOMBRE Y APELLIDOS"><input style={S.input} value={form.emergencia2Nombre} onChange={(e) => set("emergencia2Nombre", e.target.value)} /></Campo>
                <Campo etiqueta="PARENTESCO"><input style={S.input} value={form.emergencia2Parentesco} onChange={(e) => set("emergencia2Parentesco", e.target.value)} /></Campo>
                <Campo etiqueta="TELÉFONO"><input style={S.input} value={form.emergencia2Telefono} onChange={(e) => set("emergencia2Telefono", e.target.value)} /></Campo>
              </div>
            )}

            <h3 style={S.h3}>Datos de la ficha de ingreso</h3>
            <div style={S.grid3}>
              <Campo etiqueta="CÓDIGO POSTAL"><input style={S.input} value={form.codigoPostal} onChange={(e) => set("codigoPostal", e.target.value)} /></Campo>
              <Campo etiqueta="¿CRÉDITO INFONAVIT?">
                <select style={S.input} value={form.infonavit} onChange={(e) => set("infonavit", e.target.value)}><option>NO</option><option>SI</option></select>
              </Campo>
              <Campo etiqueta="NÚMERO DE CRÉDITO INFONAVIT"><input style={S.input} value={form.infonavitNumero} onChange={(e) => set("infonavitNumero", e.target.value)} /></Campo>
            </div>
            <div style={S.grid3}>
              <Campo etiqueta="¿CRÉDITO FONACOT?">
                <select style={S.input} value={form.fonacot} onChange={(e) => set("fonacot", e.target.value)}><option>NO</option><option>SI</option></select>
              </Campo>
              <Campo etiqueta="NO. DE CRÉDITO FONACOT"><input style={S.input} value={form.fonacotNumero} onChange={(e) => set("fonacotNumero", e.target.value)} /></Campo>
              <Campo etiqueta="ÚLTIMO EMPLEO"><input style={S.input} value={form.ultimoEmpleo} onChange={(e) => set("ultimoEmpleo", e.target.value)} /></Campo>
            </div>
            <div style={S.grid3}>
              <Campo etiqueta="PUESTO DESEMPEÑADO"><input style={S.input} value={form.ultimoPuesto} onChange={(e) => set("ultimoPuesto", e.target.value)} /></Campo>
              <Campo etiqueta="BANCO (NÓMINA)"><input style={S.input} value={form.banco} onChange={(e) => set("banco", e.target.value)} /></Campo>
              <Campo etiqueta="CUENTA"><input style={S.input} value={form.cuenta} onChange={(e) => set("cuenta", e.target.value)} /></Campo>
            </div>
            <div style={S.grid2}>
              <Campo etiqueta="CLAVE INTERBANCARIA"><input style={S.input} value={form.clabe} onChange={(e) => set("clabe", e.target.value)} /></Campo>
              <Campo etiqueta="TARJETA"><input style={S.input} value={form.tarjeta} onChange={(e) => set("tarjeta", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>Datos del empleo</h3>
            <div style={S.grid3}>
              <Campo etiqueta="SUELDO BASE"><input style={S.input} value={form.sueldoBase} onChange={(e) => set("sueldoBase", e.target.value)} placeholder="Ej. 10000" /></Campo>
              <Campo etiqueta="HORARIO DE TRABAJO"><input style={S.input} value={form.horario} onChange={(e) => set("horario", e.target.value)} /></Campo>
              <Campo etiqueta="SÁBADOS"><input style={S.input} value={form.horarioSabado} onChange={(e) => set("horarioSabado", e.target.value)} /></Campo>
            </div>
            <div style={S.grid3}>
              <Campo etiqueta="TIPO DE NÓMINA">
                <select style={S.input} value={form.tipoNomina} onChange={(e) => set("tipoNomina", e.target.value)}>
                  <option value="Semanal">Semanal</option>
                  <option value="Quincenal">Quincenal</option>
                </select>
              </Campo>
              <Campo etiqueta="COMIDA"><input style={S.input} value={form.horarioComida} onChange={(e) => set("horarioComida", e.target.value)} /></Campo>
              <Campo etiqueta="LUGAR DE TRABAJO"><input style={S.input} value={form.lugarTrabajo} onChange={(e) => set("lugarTrabajo", e.target.value)} /></Campo>
            </div>

            <h3 style={S.h3}>
              Documentos recibidos ·{" "}
              <span style={{ color: estadoForm.faltan.length ? "#c62828" : "#1f8b4c" }}>
                {estadoForm.faltan.length ? `faltan ${estadoForm.faltan.length}` : "expediente completo"}
              </span>
            </h3>
            <p style={{ color: "#999", fontSize: 12, margin: "0 0 10px" }}>PDF o foto, máximo {MAX_MB} MB por archivo. Se suben al guardar.</p>
            {DOCUMENTOS.map((d) => {
              const guardados = form.documentos[d.clave] || [];
              const pendientes = nuevos[d.clave] || [];
              const noAplica = !!form.noAplica?.[d.clave];
              const ok = estadoForm.tiene(d.clave);
              return (
                <div key={d.clave} style={{ display: "grid", gridTemplateColumns: "230px 1fr auto", gap: 12, alignItems: "center", padding: "8px 0", borderTop: "1px solid #f0f0f0" }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{d.nombre}</div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: noAplica ? "#888" : ok ? "#1f8b4c" : d.opcional ? "#999" : "#c62828" }}>
                      {noAplica ? "No aplica" : ok ? "✓ Recibido" : d.opcional ? "Opcional" : "Falta"}
                    </span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {guardados.map((a) => (
                      <span key={a.path} style={chip}>
                        {urls[a.path] ? <a href={urls[a.path]} target="_blank" rel="noopener noreferrer" style={{ color: "var(--acento)", fontWeight: 700 }}>📄 {a.nombre}</a> : `📄 ${a.nombre}`}
                        <button type="button" onClick={() => quitarGuardado(d.clave, a.path)} style={chipX}>✕</button>
                      </span>
                    ))}
                    {pendientes.map((a) => (
                      <span key={a.id} style={{ ...chip, outline: "1px dashed var(--acento)" }}>
                        📄 {a.file.name}
                        <button type="button" onClick={() => quitarNuevo(d.clave, a.id)} style={chipX}>✕</button>
                      </span>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap" }}>
                    <label style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}>
                      <IconoMas />Subir
                      <input type="file" multiple accept="application/pdf,image/*" style={{ display: "none" }} onChange={(e) => { agregarArchivos(d.clave, e.target.files); e.target.value = ""; }} />
                    </label>
                    <label className="chk-sys" style={{ fontSize: 12, color: "#666" }}>
                      <input type="checkbox" checked={noAplica} onChange={(e) => set("noAplica", { ...form.noAplica, [d.clave]: e.target.checked })} />
                      <span className="checkmark"></span>
                      N/A
                    </label>
                  </div>
                </div>
              );
            })}

            <div style={{ margin: "16px 0 20px" }}>
              <label style={S.label}>NOTAS</label>
              <textarea style={{ ...S.input, minHeight: 60, resize: "vertical" }} value={form.notas} onChange={(e) => set("notas", e.target.value)} />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <button className="btn-sys" style={S.btnGris} onClick={() => descargarFichaPDF(form, logoUrl(), "FICHA-" + (form.nombre || "EMPLEADO").replace(/\s+/g, "-").toUpperCase())}>
                Generar ficha PDF con estos datos
              </button>
              <div style={{ display: "flex", gap: 10 }}>
                <button className="btn-sys" style={S.btnGris} onClick={cerrar} disabled={guardando}>Cancelar</button>
                <button className="btn-sys" style={{ ...S.btn, opacity: guardando ? 0.6 : 1 }} onClick={guardarForm} disabled={guardando}>
                  {guardando ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </div>
          </div>
        </div>
  );
}

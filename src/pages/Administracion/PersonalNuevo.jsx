import Layout from "../../components/Layout";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import DeleteButton from "../../components/DeleteButton";
import logo from "../../assets/logo.png";
import { supabase } from "../../supabaseClient";
import { useAuth } from "../../contexts/AuthContext";
import { useListaCompartida } from "../../hooks/useSharedTable";
import { descargarFichaPDF, edadDe } from "../../utils/fichaPersonal";
import { generarGafete } from "../../utils/generarGafete";
import { S, fFecha, hoyISO } from "./estilosAdmin";
import { IconoMas } from "../../components/Icons";
import CampoFecha from "../../components/CampoFecha";
import CartaResponsivaModal from "../../components/CartaResponsivaModal";
import EnviarFichaModal from "../../components/EnviarFichaModal";
import CampoOperador from "../../components/CampoOperador";
import { NIP_GENERAL_QR, errorUsuarioQR, mismoNombre, sugerirUsuario, pareceOperador } from "../../utils/operadoresQR";

const BUCKET = "personal";
const MAX_MB = 15;

const DOCUMENTOS = [
  // — Los 7 más importantes —
  { clave: "curp", nombre: "CURP" },
  { clave: "ine", nombre: "INE (frente y vuelta)" },
  { clave: "nss", nombre: "Número de seguridad social (IMSS)" },
  { clave: "rfc", nombre: "Constancia de situación fiscal (RFC)" },
  { clave: "acta", nombre: "Acta de nacimiento" },
  { clave: "caratulaBancaria", nombre: "Carátula bancaria" },
  { clave: "contrato", nombre: "Contrato laboral firmado", opcional: true },
  // — Complementarios —
  { clave: "domicilio", nombre: "Comprobante de domicilio", opcional: true },
  { clave: "ficha", nombre: "Ficha de datos personales firmada", opcional: true },
  { clave: "estudios", nombre: "Comprobante de estudios", opcional: true },
  { clave: "medico", nombre: "Certificado médico", opcional: true },
  { clave: "antecedentes", nombre: "Carta de antecedentes no penales", opcional: true },
  // — Opcionales —
  { clave: "licencia", nombre: "Licencia de conducir (operadores)", opcional: true },
  { clave: "recomendacion", nombre: "Cartas de recomendación", opcional: true },
  { clave: "responsiva", nombre: "Carta responsiva de equipo firmada", opcional: true },
  { clave: "fotos", nombre: "Fotografías tamaño infantil", opcional: true }
];

const ESTADOS_CIVILES = ["Soltero(a)", "Casado(a)", "Unión libre", "Divorciado(a)", "Viudo(a)"];
const SANGRE = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];
const PARENTESCOS_FAMILIA = ["Cónyuge / Pareja", "Mamá", "Papá", "Hermano(a)", "Hijo(a)", "Abuelo(a)", "Tío(a)", "Otro familiar"];

const EMPLEO = { empresa: "", puesto: "", desde: "", hasta: "", duracion: "", motivo: "", telefono: "" };

const NUEVO = {
  id: "", nombre: "", puesto: "", fechaIngreso: "", fechaNacimiento: "", lugarNacimiento: "", estadoCivil: "",
  tipoSangre: "", alergias: "", condicionesMedicas: "", curp: "", rfc: "", nss: "", ine: "", licencia: "", licenciaVence: "",
  escolaridad: "", domicilio: "", telefono: "", correo: "",
  familiarParentesco: "Cónyuge / Pareja", conyugeNombre: "", conyugeTelefono: "", hijos: [],
  beneficiarioNombre: "", beneficiarioParentesco: "", beneficiarioTelefono: "", beneficiarioCorreo: "", beneficiarioDireccion: "",
  emergenciaNombre: "", emergenciaParentesco: "", emergenciaTelefono: "",
  empleos: [{ ...EMPLEO }, { ...EMPLEO }],
  codigoPostal: "", infonavit: "NO", infonavitNumero: "", fonacot: "NO", fonacotNumero: "",
  ultimoEmpleo: "", ultimoPuesto: "", banco: "", cuenta: "", clabe: "", tarjeta: "",
  emergenciaCorreo: "", emergencia2Nombre: "", emergencia2Parentesco: "", emergencia2Telefono: "", emergencia2Correo: "",
  sueldoBase: "", tipoNomina: "Semanal", horario: "08:00 A 18:00 HRS", horarioSabado: "08:00 A 13:00 HRS", horarioComida: "1:00 A 14:00 HRS",
  lugarTrabajo: "Paseo Del Real Sur 313 Mza 103 lote 14 C.P. 77533 Benito Juarez",
  documentos: {}, noAplica: {}, notas: ""
};

const rutaUnica = (id, clave, nombre) => {
  const ext = (nombre.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${id}/${clave}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
};

function estadoDocs(persona, nuevos = {}, quitar = []) {
  const requeridos = DOCUMENTOS.filter((d) => !d.opcional && !persona.noAplica?.[d.clave]);
  const tiene = (clave) =>
    (persona.documentos?.[clave] || []).filter((a) => !quitar.includes(a.path)).length + (nuevos[clave] || []).length > 0;
  const faltan = requeridos.filter((d) => !tiene(d.clave));
  return { faltan, completos: requeridos.length - faltan.length, total: requeridos.length, tiene };
}

function Campo({ etiqueta, children }) {
  return (
    <div>
      <label style={S.label}>{etiqueta}</label>
      {children}
    </div>
  );
}

export default function PersonalNuevo() {
  const { isAdmin } = useAuth();
  const [personas, guardarPersonas] = useListaCompartida("personal");
  // Bitácora de asistencias (pestaña Asistencias): mismo listado de colaboradores
  const [colaboradores, guardarColaboradores] = useListaCompartida("colaboradores");
  const [aAsistencias, setAAsistencias] = useState(null); // { persona, esOperador, usuarioQR, colaborador? }
  const enAsistencias = (p) => colaboradores.find((c) => c.personalId === p.id || mismoNombre(c.nombre, p.nombre));
  // quién tiene NIP propio (si no, usa el general)
  const [conNipPropio, setConNipPropio] = useState([]);
  useEffect(() => {
    let vivo = true;
    supabase.rpc("colaboradores_con_nip").then(({ data, error }) => { if (vivo && !error && Array.isArray(data)) setConNipPropio(data); });
    return () => { vivo = false; };
  }, []);
  const tieneUsuarioQR = (c) => !!(c && c.esOperador && (c.usuarioQR || "").trim());
  // ver / crear el usuario del QR de alguien que ya está en asistencias
  const abrirUsuarioQR = (p, c) =>
    setAAsistencias({ persona: p, colaborador: c, esOperador: tieneUsuarioQR(c) ? true : c.esOperador === false ? false : true, usuarioQR: (c.usuarioQR || "").trim() || sugerirUsuario(c.nombre || p.nombre), editando: !tieneUsuarioQR(c) });
  const guardarUsuarioQR = () => {
    const { colaborador: c, esOperador } = aAsistencias;
    if (esOperador === null) return alert("Indica si es operador (Sí / No).");
    const usuarioQR = (aAsistencias.usuarioQR || "").trim().toLowerCase();
    if (esOperador) {
      const err = errorUsuarioQR(usuarioQR, c.id, colaboradores);
      if (err) return alert(err);
    }
    guardarColaboradores(colaboradores.map((x) => (x.id === c.id ? { ...x, esOperador, usuarioQR: esOperador ? usuarioQR : x.usuarioQR || "" } : x)));
    setAAsistencias(null);
    if (esOperador) alert(`Listo. ${c.nombre} entra al QR del equipo con:\nUsuario: ${usuarioQR}\nNIP: ${conNipPropio.includes(c.id) ? "su NIP propio" : NIP_GENERAL_QR}`);
  };
  const abrirAAsistencias = (p) => {
    const op = pareceOperador(p.puesto);
    setAAsistencias({ persona: p, esOperador: op ? true : null, usuarioQR: op ? sugerirUsuario(p.nombre) : "" });
  };
  const agregarAAsistencias = () => {
    const { persona: p, esOperador } = aAsistencias;
    if (esOperador === null) return alert("Indica si es operador (Sí / No).");
    if (enAsistencias(p)) { setAAsistencias(null); return alert(p.nombre + " ya está en la bitácora de asistencias."); }
    const usuarioQR = esOperador ? (aAsistencias.usuarioQR || "").trim().toLowerCase() : "";
    if (esOperador) {
      const err = errorUsuarioQR(usuarioQR, null, colaboradores);
      if (err) return alert(err);
    }
    guardarColaboradores([
      ...colaboradores,
      { id: String(Date.now()), nombre: p.nombre.trim(), puesto: (p.puesto || "").trim(), baja: false, esOperador, usuarioQR, personalId: p.id }
    ]);
    setAAsistencias(null);
    alert(p.nombre + " ya está en la bitácora de asistencias." + (esOperador ? `\n\nEntra al QR del equipo con:\nUsuario: ${usuarioQR}\nNIP: ${NIP_GENERAL_QR}` : ""));
  };
  const [modal, setModal] = useState(false);
  const [carta, setCarta] = useState(null); // null = cerrada; { persona } = abierta
  const [enviarFicha, setEnviarFicha] = useState(null); // null = cerrado; persona = abierto
  const [form, setForm] = useState(NUEVO);
  const [nuevos, setNuevos] = useState({});
  const [quitar, setQuitar] = useState([]);
  const [urls, setUrls] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const pathsModal = modal ? Object.values(form.documentos || {}).flat().map((a) => a.path) : [];
  const llave = [...new Set(pathsModal)].sort().join("|");

  useEffect(() => {
    const faltan = llave.split("|").filter((p) => p && !urls[p]);
    if (!faltan.length) return;
    let vivo = true;
    supabase.storage
      .from(BUCKET)
      .createSignedUrls(faltan, 3600)
      .then(({ data }) => {
        if (!vivo || !data) return;
        setUrls((u) => {
          const n = { ...u };
          data.forEach((d) => {
            if (d.signedUrl) n[d.path] = d.signedUrl;
          });
          return n;
        });
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);

  const logoUrl = () => new URL(logo, window.location.href).href;

  const abrirNuevo = () => {
    setNuevos({});
    setQuitar([]);
    setForm({ ...NUEVO, id: "PN-" + Date.now(), fechaIngreso: hoyISO(), empleos: [{ ...EMPLEO }, { ...EMPLEO }] });
    setModal(true);
  };
  const abrirEditar = (p) => {
    setNuevos({});
    setQuitar([]);
    const empleos = [...(p.empleos || [])];
    while (empleos.length < 2) empleos.push({ ...EMPLEO });
    setForm({ ...NUEVO, ...p, empleos, hijos: p.hijos || [], documentos: p.documentos || {}, noAplica: p.noAplica || {} });
    setModal(true);
  };
  const cerrar = () => setModal(false);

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

  // Sube el escaneo de la carta responsiva al expediente del empleado.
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
      setModal(false);
    } catch (e) {
      if (subidos.length) await supabase.storage.from(BUCKET).remove(subidos);
      alert("No se pudo guardar: " + (e.message || e));
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (p) => {
    const paths = Object.values(p.documentos || {}).flat().map((a) => a.path);
    await guardarPersonas(personas.filter((x) => x.id !== p.id));
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
  };

  const filtradas = personas
    .filter((p) => `${p.nombre} ${p.puesto} ${p.curp}`.toLowerCase().includes(busqueda.toLowerCase()))
    .sort((a, b) => (b.fechaIngreso || "").localeCompare(a.fechaIngreso || ""));

  if (!isAdmin) {
    return (
      <Layout>
        <div style={{ maxWidth: 700, margin: "60px auto", textAlign: "center" }}>
          <h1 style={S.h1}>Documentos de Personal</h1>
          <p style={S.sub}>Esta sección contiene información confidencial y solo está disponible para administradores.</p>
          </div>
      </Layout>
    );
  }

  const estadoForm = estadoDocs(form, nuevos, quitar);

  return (
    <Layout>
      <div style={{ width: "100%" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, gap: 10, flexWrap: "wrap" }}>
          <div>
            <h1 style={S.h1}>Documentos de Personal Nuevo</h1>
            <p style={S.sub}>Expediente de cada empleado: datos, documentos recibidos y lo que falta · {personas.length} empleados</p>
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <button className="btn-sys" style={S.btnGris} onClick={() => descargarFichaPDF({}, logoUrl(), "FICHA-EMPLEADO-EN-BLANCO")}>
              Ficha en blanco (para que la llene el empleado)
            </button>
            <button className="btn-sys btn-word" style={S.btn} onClick={() => setCarta({ persona: null })}>Carta responsiva de equipo</button>
            <button className="btn-sys btn-pdf" style={S.btn} onClick={abrirNuevo}><IconoMas />Nuevo empleado</button>
          </div>
        </div>

        <div style={S.card}>
          <label style={S.label}>BUSCAR</label>
          <input style={S.input} placeholder="Nombre, puesto o CURP" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>

        <div style={{ ...S.card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 950 }}>
            <thead>
              <tr>
                <th style={S.th}>EMPLEADO</th><th style={S.th}>INGRESO</th><th style={S.th}>DOCUMENTOS</th>
                <th style={S.th}>LO QUE FALTA</th><th style={{ ...S.th, width: 210 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 ? (
                <tr><td colSpan={5} style={{ ...S.td, textAlign: "center", color: "#999", padding: 40 }}>
                  No hay empleados registrados. Usa "Nuevo empleado".
                </td></tr>
              ) : filtradas.map((p) => {
                const e = estadoDocs(p);
                const pct = e.total ? Math.round((e.completos / e.total) * 100) : 100;
                return (
                  <tr key={p.id}>
                    <td style={{ ...S.td, cursor: "pointer" }} onClick={() => abrirEditar(p)}>
                      <strong>{p.nombre}</strong>
                      <div style={{ color: "#888", fontSize: 12 }}>{p.puesto || "Sin puesto"}</div>
                    </td>
                    <td style={S.td}>{fFecha(p.fechaIngreso)}</td>
                    <td style={S.td}>
                      <div style={{ width: 130, height: 8, background: "#eee", borderRadius: 0, overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: pct === 100 ? "#1f8b4c" : "var(--acento)" }} />
                      </div>
                      <div style={{ fontSize: 12, color: "#666", marginTop: 3 }}>{e.completos}/{e.total} · {pct}%</div>
                    </td>
                    <td style={{ ...S.td, fontSize: 13, color: e.faltan.length ? "#c62828" : "#1f8b4c" }}>
                      {e.faltan.length === 0
                        ? "✓ Expediente completo"
                        : e.faltan.slice(0, 3).map((d) => d.nombre).join(", ") + (e.faltan.length > 3 ? ` y ${e.faltan.length - 3} más` : "")}
                    </td>
                    <td style={{ ...S.td, whiteSpace: "nowrap", textAlign: "right" }}>
                      <button className="btn-sys" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => abrirEditar(p)}>Editar</button>{" "}
                      <button className="btn-sys" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => descargarFichaPDF(p, logoUrl(), "FICHA-" + p.nombre.replace(/\s+/g, "-").toUpperCase())}>Ficha PDF</button>{" "}
                      <button className="btn-sys" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => { const c = enAsistencias(p); generarGafete(p, logoUrl(), tieneUsuarioQR(c) ? { usuario: c.usuarioQR.trim().toLowerCase(), nip: conNipPropio.includes(c.id) ? "" : NIP_GENERAL_QR } : null); }}>Generar Gafete</button>{" "}
                      {(() => { const hoy = new Date(); const vence = p.licenciaVence ? new Date(p.licenciaVence + "T12:00:00") : null; const dias = vence ? Math.ceil((vence - hoy) / 86400000) : null; return vence ? (<span style={{ display: "inline-flex", alignItems: "center", gap: 4, background: dias < 0 ? "#fde8e8" : dias <= 60 ? "#fff9c4" : "#e8f5e9", color: dias < 0 ? "#c62828" : dias <= 60 ? "#856a00" : "#1f8b4c", border: `1px solid ${dias < 0 ? "#ef9a9a" : dias <= 60 ? "#ffe082" : "#a5d6a7"}`, borderRadius: 0, padding: "3px 8px", fontSize: 12, fontWeight: 700, marginRight: 6 }}>{dias < 0 ? "⚠ Licencia vencida" : dias <= 60 ? `⚠ Licencia vence en ${dias}d` : `✓ Lic. vence ${fFecha(p.licenciaVence)}`}</span>) : null; })()}
                      <button className="btn-sys" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => setCarta({ persona: p })}>Responsiva</button>{" "}
                      <button className="btn-sys btn-azul-claro" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => setEnviarFicha(p)}>Enviar ficha</button>{" "}
                      {enAsistencias(p) ? (
                        <>
                          <Link to="/asistencias" title="Ya está en la bitácora de asistencias" style={{ display: "inline-block", background: "#e8f5e9", border: "1px solid #a5d6a7", color: "#1f8b4c", fontSize: 12, fontWeight: 700, padding: "5px 9px", marginRight: 6, textDecoration: "none", verticalAlign: "middle" }}>✓ En asistencias</Link>
                          {tieneUsuarioQR(enAsistencias(p)) ? (
                            <button className="btn-sys" title="Ver usuario y NIP para el QR del equipo" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => abrirUsuarioQR(p, enAsistencias(p))}>Usuario y NIP</button>
                          ) : (
                            <button className="btn-sys btn-excel" title="Crear usuario para marcar asistencia con el QR" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => abrirUsuarioQR(p, enAsistencias(p))}>Crear usuario QR</button>
                          )}{" "}
                        </>
                      ) : (
                        <><button className="btn-sys btn-excel" style={{ ...S.btnGris, padding: "6px 12px", fontSize: 13 }} onClick={() => abrirAAsistencias(p)}>Agregar a bitácora de asistencias</button>{" "}</>
                      )}
                      <span style={{ display: "inline-block" }}>
                        <DeleteButton size="sm" title="Eliminar empleado y sus documentos" onConfirm={() => eliminar(p)} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {aAsistencias && (
        <div style={S.modalBg} onClick={() => setAAsistencias(null)}>
          <div style={{ ...S.modal, maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 4px" }}>
              {!aAsistencias.colaborador ? "Agregar trabajador a bitácora de asistencias" : aAsistencias.editando ? "Usuario para el QR del equipo" : "Usuario y NIP del QR"}
            </h3>
            <p style={{ color: "#666", margin: "0 0 18px", fontSize: 14 }}>
              <strong style={{ color: "#111" }}>{aAsistencias.persona.nombre}</strong>{aAsistencias.persona.puesto ? " · " + aAsistencias.persona.puesto : ""}
              <br />{aAsistencias.colaborador ? "Con estos datos marca su entrada y salida escaneando el QR del equipo." : "Aparecerá en Asistencias para pasarle lista cada semana."}
            </p>
            {aAsistencias.colaborador && !aAsistencias.editando ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  {[["USUARIO", aAsistencias.colaborador.usuarioQR.trim().toLowerCase()], ["NIP", conNipPropio.includes(aAsistencias.colaborador.id) ? "Propio" : NIP_GENERAL_QR]].map(([k, v]) => (
                    <div key={k} style={{ border: "2px solid #111", padding: "14px 16px", textAlign: "center" }}>
                      <div style={{ fontSize: 11, fontWeight: 800, color: "#888", letterSpacing: 0.6 }}>{k}</div>
                      <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: 1, marginTop: 4 }}>{v}</div>
                    </div>
                  ))}
                </div>
                <p style={{ color: "#888", fontSize: 12.5, margin: "10px 0 0", textAlign: "center" }}>
                  {conNipPropio.includes(aAsistencias.colaborador.id) ? "Tiene un NIP propio (va cifrado, no se puede ver)." : "El NIP es el general, igual para todos los operadores."}
                </p>
              </>
            ) : (
            <CampoOperador
              esOperador={aAsistencias.esOperador}
              usuario={aAsistencias.usuarioQR}
              nombre={aAsistencias.persona.nombre}
              onCambio={(v) => setAAsistencias((a) => ({ ...a, ...v }))}
            />
            )}
            {aAsistencias.esOperador === true && !aAsistencias.colaborador && (
              <p style={{ color: "#888", fontSize: 12.5, margin: "10px 0 0", textAlign: "center" }}>Con ese usuario y el NIP marca su entrada y salida escaneando el QR del equipo.</p>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 22 }}>
              {!aAsistencias.colaborador ? (
                <>
                  <button className="btn-sys" style={S.btnGris} onClick={() => setAAsistencias(null)}>Cancelar</button>
                  <button className="btn-sys btn-excel" style={S.btn} onClick={agregarAAsistencias}><IconoMas />Agregar</button>
                </>
              ) : aAsistencias.editando ? (
                <>
                  <button className="btn-sys" style={S.btnGris} onClick={() => setAAsistencias(null)}>Cancelar</button>
                  <button className="btn-sys btn-excel" style={S.btn} onClick={guardarUsuarioQR}>Guardar</button>
                </>
              ) : (
                <>
                  <button className="btn-sys" style={S.btnGris} onClick={() => setAAsistencias((a) => ({ ...a, editando: true }))}>Cambiar usuario</button>
                  <button className="btn-sys" style={S.btn} onClick={() => setAAsistencias(null)}>Cerrar</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {modal && (
        <div style={S.modalBg} onClick={() => !guardando && cerrar()}>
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
      )}
      {carta && <CartaResponsivaModal personas={personas} persona={carta.persona} onClose={() => setCarta(null)} onSubirEscaneo={subirEscaneoCarta} onAbrirArchivo={abrirArchivoCarta} />}
      {enviarFicha && <EnviarFichaModal persona={enviarFicha} logo={logoUrl()} onClose={() => setEnviarFicha(null)} />}
    </Layout>
  );
}

const chip = { background: "#f3f6f9", borderRadius: 14, padding: "3px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 };
const chipX = { border: "none", background: "transparent", color: "#c62828", cursor: "pointer", fontSize: 12, padding: 0 };

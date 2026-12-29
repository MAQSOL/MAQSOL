import { IconoMas } from "../../components/Icons";
import Layout from "../../components/Layout";
import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import logo from "../../assets/logo.png";
import "../Clientes/Ventas.css";
import { descargarExcelBonito, nombreArchivoSemana } from "../../utils/exportExcel";
import { abrirDocPDF, encabezadoDoc, hoyMX, AZUL, AZUL_TENUE } from "../../utils/pdfFormato";
import DeleteButton from "../../components/DeleteButton";
import AsistenciaExterna from "./AsistenciaExterna";
import { supabase } from "../../supabaseClient";
import { registrarActividad } from "../../utils/actividad";
import { DIAS, DIA_DESCANSO, lunesDeLaSemana, numeroDeSemana, formatoCorto, minutosATexto, extrasDelDia } from "../../utils/semanas";
import HistorialAsistencias from "./HistorialAsistencias";
import { hora12 } from "../../utils/hora12";
import { llenarSemanaAuto, isoLocal, HORARIO_AUTO } from "../../utils/asistenciaAuto";
import DetalleQR, { CeldaQR, AvisoPendientesQR, EtiquetaUsuarioQR, RegistroManualQR } from "./AsistenciaQR";
import CampoOperador from "../../components/CampoOperador";
import { NIP_GENERAL_QR, sugerirUsuario, errorUsuarioQR, pendienteQR, pideCorreccion, pareceOperador, tipoDe, rolDe } from "../../utils/operadoresQR";
import { useAuth } from "../../contexts/AuthContext";
import { tokenFresco } from "../../utils/sesion";
import { IconoLapiz } from "../../components/Icons";
import { IconoFirmaLinea, IconoNotaLinea } from "../../components/IconosLinea";
import { useListaCompartida } from "../../hooks/useSharedTable";
import EnviarCorreoModal from "../../components/EnviarCorreoModal";
import { descargarAsistenciaPDF } from "../../utils/asistenciaPDF";
import ReportesOperador from "./ReportesOperador";
import HojaFirmasModal from "./HojaFirmasModal";
import { hojaFirmasAsistenciaPDF, trabajadoresHoja, nombreArchivoHoja } from "../../utils/hojaFirmasAsistencia";
import ListaColaboradores from "./ListaColaboradores";
import AsistenciaQuincenal from "./AsistenciaQuincenal";

const VINO = "var(--acento)";
const VERDE = "#2e7d32";
// botones de acción de arriba (Agregar colaborador, Colaboradores, Reportes de operador): estilo btn-sys
const BOTON_ACCION = { display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "42px", padding: "0 18px", fontSize: "14px", whiteSpace: "nowrap" };
const ROJO = "#b00020";
const INHABIL = "#5f6b7a"; // día inhábil (festivo / no laborable)

const esMismoDia = (a, b) =>
  a.getDate() === b.getDate() &&
  a.getMonth() === b.getMonth() &&
  a.getFullYear() === b.getFullYear();

// Caja de observaciones con su propio estado: escribir no re-renderiza la tabla completa.
function AreaObservaciones({ inicial, onTexto, estilo }) {
  const [v, setV] = useState(inicial);
  return (
    <textarea
      autoFocus
      value={v}
      onChange={(e) => { setV(e.target.value); onTexto(e.target.value); }}
      placeholder="Permisos, retardos, incapacidad, motivo de las horas extra, notas..."
      style={estilo}
    />
  );
}

// Puestos de selección rápida (además de los que ya hay en la lista de colaboradores)
const PUESTOS_BASE = [
  "Operador",
  "Operador de Maquinaria",
  "Ayudante General",
  "Auxiliar Técnico",
  "Técnico",
  "Soldador",
  "Chofer",
  "Almacenista",
  "Supervisor",
  "Administrativo"
];

// Botones para elegir el puesto con un clic (se sigue pudiendo escribir a mano)
function PuestosRapidos({ valor, existentes = [], onElegir }) {
  const lista = [...PUESTOS_BASE];
  existentes.forEach((p) => {
    const t = (p || "").trim();
    if (t && !lista.some((x) => x.toLowerCase() === t.toLowerCase())) lista.push(t);
  });
  const actual = (valor || "").trim().toLowerCase();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center", width: "100%" }}>
      {lista.map((p) => {
        const activo = p.toLowerCase() === actual;
        return (
          <button
            key={p}
            type="button"
            className={"btn-sys" + (activo ? " btn-activo" : "")}
            onClick={() => onElegir(activo ? "" : p)}
            style={{
              color: "#111",
              border: "2px solid #111",
              borderRadius: 0,
              padding: "6px 12px",
              fontSize: "12.5px",
              fontWeight: 700,
              cursor: "pointer",
              fontFamily: "'Montserrat',sans-serif"
            }}
          >
            {p}
          </button>
        );
      })}
    </div>
  );
}

function Asistencias() {

  const [pestana, setPestana] = useState("semanal");
  const [enviarCorreo, setEnviarCorreo] = useState(false);
  const [hojaFirmas, setHojaFirmas] = useState(false);

  // ==========================
  // COLABORADORES
  // ==========================

  const [colaboradores, guardarColaboradores] = useListaCompartida("colaboradores");
  // la lista semanal es del personal operativo; los de oficina van en la pestaña Quincenal
  const semanales = colaboradores.filter((c) => tipoDe(c) === "operativo");
  const deOficina = colaboradores.filter((c) => tipoDe(c) === "oficina");
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoPuesto, setNuevoPuesto] = useState("");
  const [nuevoOperador, setNuevoOperador] = useState({ esOperador: null, usuarioQR: "" });
  // el alta va en una ventana que se abre con el botón "Agregar colaborador" (junto a Reportes de operador)
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [nuevoTipo, setNuevoTipo] = useState("operativo"); // operativo = semanal, oficina = quincenal
  const [filaSel, setFilaSel] = useState(null); // renglón elegido: se pinta gris clarito
  const [listaAbierta, setListaAbierta] = useState(false);
  const cerrarAlta = () => {
    setAltaAbierta(false);
    setNuevoNombre("");
    setNuevoPuesto("");
    setNuevoOperador({ esOperador: null, usuarioQR: "" });
  };

  const agregarColaborador = () => {
    if (!nuevoNombre.trim()) {
      alert("Escribe el nombre del colaborador");
      return;
    }
    if (nuevoOperador.esOperador === null) {
      alert("Indica si es operador (Sí / No).");
      return;
    }
    const usuarioQR = nuevoOperador.esOperador ? nuevoOperador.usuarioQR.trim().toLowerCase() : "";
    if (nuevoOperador.esOperador) {
      const err = errorUsuarioQR(usuarioQR, null, colaboradores);
      if (err) return alert(err);
    }
    guardarColaboradores([
      ...colaboradores,
      {
        id: String(Date.now()),
        nombre: nuevoNombre.trim(),
        puesto: nuevoPuesto.trim(),
        baja: false,
        esOperador: nuevoOperador.esOperador,
        usuarioQR,
        tipo: nuevoTipo
      }
    ]);
    if (nuevoOperador.esOperador) alert(`Listo. ${nuevoNombre.trim()} entra al QR del equipo con:\n\nUsuario: ${usuarioQR}\nNIP: ${NIP_GENERAL_QR}`);
    cerrarAlta();
  };

  const toggleBaja = (id) => {
    guardarColaboradores(
      colaboradores.map((c) =>
        c.id === id ? { ...c, baja: !c.baja } : c
      )
    );
  };

  const eliminarColaborador = (id) => {
    guardarColaboradores(colaboradores.filter((c) => c.id !== id));
  };

  // editar nombre / puesto (el id no cambia: sus asistencias de todas las semanas siguen ligadas)
  const [editando, setEditando] = useState(null);
  const guardarEdicion = () => {
    const nombre = (editando.nombre || "").trim();
    if (!nombre) {
      alert("El nombre no puede quedar vacío");
      return;
    }
    const esOperador = editando.esOperador === true;
    const usuarioQR = esOperador ? (editando.usuarioQR || "").trim().toLowerCase() : (editando.usuarioQR || "");
    if (esOperador) {
      const err = errorUsuarioQR(usuarioQR, editando.id, colaboradores);
      if (err) return alert(err);
    }
    guardarColaboradores(
      colaboradores.map((c) =>
        c.id === editando.id
          ? {
              ...c, nombre, puesto: (editando.puesto || "").trim(), esOperador, usuarioQR,
              // asistencia automática: desde el lunes de esta semana (se llenan los días vacíos hasta hoy)
              asistenciaAuto: editando.auto ? (c.asistenciaAuto || { ...HORARIO_AUTO, desde: isoLocal(lunesDeLaSemana(new Date())) }) : null
            }
          : c
      )
    );
    setEditando(null);
  };

  // ==========================
  // SEMANA
  // ==========================

  const [lunes, setLunes] = useState(() => lunesDeLaSemana(new Date()));
  const hoy = new Date();

  const fechasSemana = DIAS.map((_, i) => {
    const d = new Date(lunes);
    d.setDate(d.getDate() + i);
    return d;
  });

  const claveSemana = `${lunes.getFullYear()}-S${numeroDeSemana(lunes)}`;

  const cambiarSemana = (delta) => {
    const d = new Date(lunes);
    d.setDate(d.getDate() + delta * 7);
    setLunes(d);
  };

  // ==========================
  // REGISTROS
  // ==========================

  const [registros, setRegistros] = useState({});
  const [cargado, setCargado] = useState(false); // ya llegaron las asistencias de la base
  const [registrosQR, setRegistrosQR] = useState({}); // lo que marcan los operadores desde el QR (tabla aparte)
  const [detalleQR, setDetalleQR] = useState(null); // { c, i }: día marcado por QR abierto
  const { esAdminReal } = useAuth(); // solo un administrador cambia la hora que marcó el operador
  // operadores con NIP propio (va cifrado: solo se sabe que lo tienen)
  const [conNipPropio, setConNipPropio] = useState([]);
  useEffect(() => {
    let vivo = true;
    supabase.rpc("colaboradores_con_nip").then(({ data, error }) => { if (vivo && !error && Array.isArray(data)) setConNipPropio(data); });
    return () => { vivo = false; };
  }, []);
  const guardando = useRef(0); // guardados en camino: mientras haya, no se recarga encima

  useEffect(() => {
    const porSemana = (data) => {
      const todo = {};
      data.forEach((r) => {
        todo[r.id] = r.data || {};
      });
      return todo;
    };
    const cargar = () => {
      if (guardando.current) return;
      supabase
        .from("asistencias")
        .select("*")
        .then(({ data }) => {
          if (!data || guardando.current) return;
          setRegistros(porSemana(data));
          setCargado(true);
        });
      supabase
        .from("asistencias_qr")
        .select("*")
        .then(({ data, error }) => {
          if (!error && data) setRegistrosQR(porSemana(data));
        });
    };
    cargar();
    // al volver a esta pestaña se ven las entradas/salidas que los operadores marcaron desde el QR
    window.addEventListener("focus", cargar);
    return () => window.removeEventListener("focus", cargar);
  }, []);

  // Cambia la semana partiendo de lo más nuevo en la base (no de lo que había en pantalla),
  // para no borrar una entrada que un operador acaba de marcar desde el QR.
  const escribirSemana = async (mutar) => {
    const clave = claveSemana;
    setRegistros((prev) => {
      const copia = JSON.parse(JSON.stringify(prev));
      copia[clave] = mutar(copia[clave] || {});
      return copia;
    });
    guardando.current++;
    try {
      const { data: fila, error: e1 } = await supabase.from("asistencias").select("data").eq("id", clave).maybeSingle();
      if (e1) throw e1;
      const semana = mutar(JSON.parse(JSON.stringify(fila?.data || {})));
      const { error } = await supabase.from("asistencias").upsert({
        id: clave,
        data: semana,
        updated_at: new Date().toISOString()
      });
      if (error) throw error;
      registrarActividad("asistencias", "agregar", { semana: numeroDeSemana(lunes) }, clave);
      if (guardando.current === 1) setRegistros((prev) => ({ ...prev, [clave]: semana }));
    } catch (err) {
      alert("No se pudo guardar la asistencia: " + (err.message || err));
    } finally {
      guardando.current--;
    }
  };

  // asistencia automática (ej. Jonatan): al abrir la semana se llenan sus días vacíos hasta hoy
  const autoHecho = useRef("");
  useEffect(() => {
    if (!cargado || !colaboradores.some((c) => c.asistenciaAuto && !c.baja)) return;
    const fechasISO = fechasSemana.map(isoLocal);
    const hoyISO = isoLocal(new Date());
    const llave = claveSemana + "|" + hoyISO + "|" + colaboradores.filter((c) => c.asistenciaAuto).map((c) => c.id).join(",");
    if (autoHecho.current === llave) return;
    if (!llenarSemanaAuto(registros[claveSemana], colaboradores, fechasISO, hoyISO).cambios) { autoHecho.current = llave; return; }
    autoHecho.current = llave;
    Promise.resolve().then(() => escribirSemana((semana) => llenarSemanaAuto(semana, colaboradores, fechasISO, hoyISO).semana));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargado, claveSemana, colaboradores, registros]);

  const obtenerDia = (id, i) =>
    registros?.[claveSemana]?.[id]?.[i] || {
      estado: "",
      entrada: "",
      salida: "",
      observaciones: ""
    };

  // Corregir / borrar lo del QR (tabla asistencias_qr), también sobre lo más nuevo
  const escribirQR = async (mutar) => {
    const clave = claveSemana;
    setRegistrosQR((prev) => ({ ...prev, [clave]: mutar(JSON.parse(JSON.stringify(prev[clave] || {}))) }));
    const { data: fila, error: e1 } = await supabase.from("asistencias_qr").select("data").eq("id", clave).maybeSingle();
    if (e1) return alert("No se pudo guardar: " + e1.message);
    const semana = mutar(JSON.parse(JSON.stringify(fila?.data || {})));
    const { error } = await supabase.from("asistencias_qr").upsert({ id: clave, data: semana, updated_at: new Date().toISOString() });
    if (error) alert("No se pudo guardar: " + error.message);
    else setRegistrosQR((prev) => ({ ...prev, [clave]: semana }));
  };

  // marca por QR (o puede): operadores y cualquiera con usuario de QR, aunque su puesto sea técnico (ej. Jonatan)
  const marcaQR = (c) => rolDe(c) === "operador" || c?.esOperador === true || !!(c?.usuarioQR || "").trim();
  const qrDe = (id, i) => registrosQR?.[claveSemana]?.[id]?.[i] || null;

  // Confirmar lo que marcó el operador por QR: queda como "Asistió" con su entrada y salida
  // (las observaciones se quedan) y el día del QR queda como confirmado.
  // lista: [{ id, i, r }] donde r trae la entrada/salida a guardar (la del QR o la ajustada en oficina)
  const confirmarQR = (todos) => {
    const lista = todos.filter(({ id, i }) => esAdminReal || !pideCorreccion(qrDe(id, i)));
    if (!lista.length) return;
    escribirSemana((semana) => {
      lista.forEach(({ id, i, r }) => {
        if (!semana[id]) semana[id] = {};
        const prev = semana[id][i] || {};
        semana[id][i] = { ...DIA_VACIO, ...prev, estado: "A", entrada: r.entrada || "", salida: r.salida || "" };
      });
      return semana;
    });
    const cuando = new Date().toISOString();
    escribirQR((sem) => {
      lista.forEach(({ id, i, r }) => {
        const prev = sem[id]?.[i];
        if (!prev) return;
        const ajustado = (prev.entrada || "") !== (r.entrada || "") || (prev.salida || "") !== (r.salida || "");
        const { solicitudCorreccion, incorrecto, incorrectoEn, incorrectoMotivo, ...resto } = prev;
        void incorrecto; void incorrectoEn; void incorrectoMotivo;
        sem[id][i] = { ...resto, entrada: r.entrada || "", salida: r.salida || "", confirmado: true, confirmadoEn: cuando, ...(ajustado ? { editadoEnOficina: true } : {}),
          ...(solicitudCorreccion ? { solicitudAtendida: { ...solicitudCorreccion, atendidaEn: cuando } } : {}) };
      });
      return sem;
    });
  };

  // la oficina revisó lo que marcó y está mal: no pasa a la asistencia (se puede abrir y confirmar después)
  // lo marca como incorrecto y el bot le avisa al trabajador por Telegram (con el motivo, si se escribe)
  const incorrectoQR = async (c, i) => {
    const razon = window.prompt(`Marcar como INCORRECTO lo que ${c.nombre} marcó el ${DIAS[i].toLowerCase()}.\n\nNo pasa a la asistencia y el bot le avisa por Telegram.\nEscribe el motivo para el trabajador (opcional):`, "");
    if (razon === null) return; // canceló
    const r = qrDe(c.id, i) || {};
    const cuando = new Date().toISOString();
    escribirQR((sem) => {
      if (sem[c.id]?.[i]) sem[c.id][i] = { ...sem[c.id][i], incorrecto: true, incorrectoEn: cuando, ...(razon.trim() ? { incorrectoMotivo: razon.trim() } : {}) };
      return sem;
    });
    try {
      const token = await tokenFresco();
      const resp = await fetch("/api/avisar-operador", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tipo: "incorrecto", colaborador: c.id, dia: `${DIAS[i]} ${formatoCorto(fechasSemana[i])}`, entrada: r.entrada || "", salida: r.salida || "", razon: razon.trim() }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) alert("Quedó marcado como incorrecto, pero no se pudo avisar por Telegram: " + (j.error || "intenta más tarde."));
      else if (!j.enviados) alert(`Quedó marcado como incorrecto. ${c.nombre} no tiene el bot de Telegram abierto, así que no se le pudo avisar.`);
    } catch {
      alert("Quedó marcado como incorrecto, pero no se pudo avisar por Telegram (sin conexión).");
    }
  };

  // se equivocó al marcar (ej. marcó la salida junto con la entrada): se borra lo que marcó ese día para que
  // vuelva a marcar entrada y salida. Si es hoy, el servidor le da acceso aunque ya pasó la hora de entrada.
  // solo el día de HOY se puede volver a marcar
  const esHoyQR = (i) => {
    const f = fechasSemana[i], h = new Date();
    return !!f && f.getFullYear() === h.getFullYear() && f.getMonth() === h.getMonth() && f.getDate() === h.getDate();
  };
  const reiniciarQR = async (c, i) => {
    if (!esAdminReal || !esHoyQR(i)) return;
    const r = qrDe(c.id, i) || {};
    if (r.reporte) {
      alert(`${c.nombre} ya guardó su reporte de ese día (folio ${r.reporte.folio || "—"}). Primero bórralo en "Reportes de operador" y después reinicia.`);
      return;
    }
    const dia = `${DIAS[i]} ${formatoCorto(fechasSemana[i])}`;
    const horas = [r.entrada && "entrada " + r.entrada, r.salida && "salida " + r.salida].filter(Boolean).join(" y ");
    if (!window.confirm(`¿Reiniciar el registro de ${c.nombre} del ${dia.toLowerCase()}?\n\nSe borra lo que marcó${horas ? " (" + horas + ")" : ""} y podrá volver a marcar su entrada y su salida. El bot le avisa por Telegram.`)) return;
    escribirQR((sem) => {
      if (sem[c.id]) delete sem[c.id][i];
      return sem;
    });
    setDetalleQR(null);
    try {
      const token = await tokenFresco();
      const resp = await fetch("/api/avisar-operador", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tipo: "reiniciar", colaborador: c.id, dia, hoy: true }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) alert("Se reinició, pero no se pudo avisar por Telegram ni darle acceso fuera de horario: " + (j.error || "intenta más tarde."));
      else if (!j.enviados) alert(`Se reinició. ${c.nombre} no tiene el bot de Telegram abierto, así que avísale tú que vuelva a marcar.`);
    } catch {
      alert("Se reinició, pero no se pudo avisar por Telegram (sin conexión).");
    }
  };

  // La oficina registra a mano la entrada o la salida de un operador que no pudo marcarla (queda en su
  // registro del día, así ya puede marcar lo que sigue con la app o el bot). Si es de hoy, el bot le avisa.
  const registrarManualQR = async (c, i, tipo, hora, horometro) => {
    if (!esAdminReal || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora || "")) return;
    const r = qrDe(c.id, i) || {};
    if (r.confirmado) return alert("Ese día ya está confirmado.");
    if (r[tipo]) return alert(`Ya tiene su ${tipo} a las ${r[tipo]}.`);
    if (tipo === "salida" && hora <= (r.entrada || "")) return alert(`La salida (${hora}) tiene que ser después de la entrada (${r.entrada}).`);
    const dia = `${DIAS[i]} ${formatoCorto(fechasSemana[i])}`;
    if (!window.confirm(`¿Registrar la ${tipo} de ${c.nombre} del ${dia.toLowerCase()} a las ${hora}?`)) return;
    const marca = { tipo, hora, equipo: "Registrada por la oficina", equipoId: c.asignacionQR?.equipoId || null, horometro: horometro || null,
      origen: "oficina", porOficina: true, en: new Date().toISOString() };
    await escribirQR((sem) => {
      if (!sem[c.id]) sem[c.id] = {};
      const prev = sem[c.id][i] || { entrada: "", salida: "" };
      if (prev[tipo]) return sem; // alguien la marcó mientras tanto
      sem[c.id][i] = { ...prev, [tipo]: hora, marcas: [...(prev.marcas || []), marca] };
      return sem;
    });
    registrarActividad("asistencias", "editar", { registroManual: tipo, colaborador: c.nombre, dia, hora }, claveSemana);
    if (!esHoyQR(i)) return;
    try {
      const token = await tokenFresco();
      const resp = await fetch("/api/avisar-operador", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tipo: "manual", colaborador: c.id, marca: tipo, hora }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) alert("Se registró, pero no se pudo avisar por Telegram: " + (j.error || "intenta más tarde."));
      else if (!j.enviados) alert(`Se registró. ${c.nombre} no tiene el bot de Telegram abierto, así que avísale tú.`);
    } catch {
      alert("Se registró, pero no se pudo avisar por Telegram (sin conexión).");
    }
  };

  const borrarQR = (c, i) => {
    if (!esAdminReal) return;
    if (!window.confirm(`¿Borrar lo que ${c.nombre} marcó por QR el ${DIAS[i].toLowerCase()}? La asistencia del día no se toca.`)) return;
    escribirQR((sem) => {
      if (sem[c.id]) delete sem[c.id][i];
      return sem;
    });
    setDetalleQR(null);
  };

  const DIA_VACIO = { estado: "", entrada: "", salida: "", observaciones: "" };
  const actualizarDia = (id, i, cambios) =>
    escribirSemana((semana) => {
      if (!semana[id]) semana[id] = {};
      semana[id][i] = { ...DIA_VACIO, ...(semana[id][i] || {}), ...cambios, editado: true, auto: false };
      return semana;
    });

  const ciclarEstado = (id, i) => {
    const actual = obtenerDia(id, i);
    const nuevo =
      actual.estado === "" ? "A" : actual.estado === "A" ? "F" : "";

    const cambios = { estado: nuevo };

    if (nuevo === "A" && !actual.entrada && !actual.salida && i !== DIA_DESCANSO) {
      cambios.entrada = "08:00";
      cambios.salida = "18:00";
    }

    actualizarDia(id, i, cambios);
  };

  // ==========================
  // HORAS EXTRAS
  // ==========================


  const resumenColaborador = (id) => {
    let asistencias = 0;
    let faltas = 0;
    let extras = 0;

    DIAS.forEach((_, i) => {
      const dia = obtenerDia(id, i);
      if (dia.estado === "A") asistencias++;
      if (dia.estado === "F" && i !== DIA_DESCANSO) faltas++;
      extras += extrasDelDia(dia, i);
    });

    return { asistencias, faltas, extras };
  };

  const totalExtrasSemana = semanales.reduce(
    (acc, c) => acc + resumenColaborador(c.id).extras,
    0
  );

  // ==========================
  // DETALLE
  // ==========================

  const [detalle, setDetalle] = useState(null);

  // ==========================
  // OBSERVACIONES POR EMPLEADO (de toda la semana)
  // ==========================

  const [obsModal, setObsModal] = useState(null);
  const [obsTexto, setObsTexto] = useState("");
  const obsRef = useRef("");

  const obsSemana = (id) => registros?.[claveSemana]?.[id]?.obs || "";

  const guardarObsSemana = (id, texto) =>
    escribirSemana((semana) => {
      if (!semana[id]) semana[id] = {};
      semana[id].obs = texto.trim();
      return semana;
    });

  const abrirObs = (c) => {
    const t = obsSemana(c.id);
    obsRef.current = t;
    setObsTexto(t);
    setObsModal(c);
  };

  const extrasPorDia = (id) =>
    DIAS.map((nombreDia, i) => ({
      i,
      nombreDia,
      min: extrasDelDia(obtenerDia(id, i), i)
    })).filter((d) => d.min > 0);

  const extrasTexto = (id) => {
    const lista = extrasPorDia(id);
    if (!lista.length) return "";
    const total = lista.reduce((s, d) => s + d.min, 0);
    return (
      "Horas extra: " +
      lista
        .map((d) => `${d.nombreDia.slice(0, 3)} ${formatoCorto(fechasSemana[d.i])} +${minutosATexto(d.min)}`)
        .join(", ") +
      ` (total ${minutosATexto(total)})`
    );
  };

  const tieneObs = (id) =>
    !!(obsSemana(id) || DIAS.some((_, i) => obtenerDia(id, i).observaciones));

  // ==========================
  // DESCARGAS
  // ==========================

  const descargarExcel = () => {
    const columnas = [
      "Colaborador", "Puesto", "Día", "Fecha", "Estado",
      "Entrada", "Salida", "Horas extras", "Observaciones", "Obs. de la semana"
    ];
    const filas = [];

    semanales.forEach((c) => {
      DIAS.forEach((nombreDia, i) => {
        const dia = obtenerDia(c.id, i);
        const estadoTexto =
          dia.estado === "A" ? "Asistió" : dia.estado === "F" ? "Falta" : dia.estado === "I" ? "Día inhábil" : "";
        const extras = extrasDelDia(dia, i);
        filas.push([
          c.nombre, c.puesto, nombreDia, formatoCorto(fechasSemana[i]),
          estadoTexto, hora12(dia.entrada), hora12(dia.salida),
          extras > 0 ? minutosATexto(extras) : "",
          dia.observaciones || "",
          i === 0 ? obsSemana(c.id) : ""
        ]);
      });
    });

    descargarExcelBonito({
      titulo: "Lista de Asistencia",
      subtitulo: `Semana ${numeroDeSemana(lunes)} \u00b7 ${lunes.getFullYear()} \u00b7 Del ${formatoCorto(fechasSemana[0])} al ${formatoCorto(fechasSemana[6])}`,
      columnas,
      filas,
      nombreArchivo: nombreArchivoSemana("A", lunes)
    });
  };

  const DIAS_PDF = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
  const pad2 = (n) => String(n).padStart(2, "0");
  const fechaLarga = (d) =>
    `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;

  // PDF de la semana como base64, para adjuntarlo al correo
  const infoSemanaPDF = () => {
    const mesCrudo = lunes.toLocaleDateString("es-MX", { month: "long" });
    const mes = mesCrudo.charAt(0).toUpperCase() + mesCrudo.slice(1).toLowerCase();
    const semana = numeroDeSemana(lunes);
    const nombreArchivo = `A-SEMANA${semana}-${String(lunes.getMonth() + 1).padStart(2, "0")}${lunes.getFullYear()}`;
    return { mes, semana, nombreArchivo };
  };

  const asistenciaPDFBase64 = () => {
    const { mes, semana, nombreArchivo } = infoSemanaPDF();
    const tarjetas = semanales.map((c) => ({
      nombre: c.nombre,
      puesto: c.puesto,
      dias: DIAS_PDF.map((nombreDia, i) => ({
        dia: nombreDia.charAt(0).toUpperCase() + nombreDia.slice(1),
        fecha: fechaLarga(fechasSemana[i]),
        estado: obtenerDia(c.id, i).estado,
        descanso: i === DIA_DESCANSO,
      })),
      obs: [extrasTexto(c.id), obsSemana(c.id), ...DIAS_PDF.map((_, i) => obtenerDia(c.id, i).observaciones)]
        .filter(Boolean)
        .join(" · "),
    }));
    return descargarAsistenciaPDF({
      subtitulo: `${mes} · Semana ${semana} · ${lunes.getFullYear()}`,
      mes, semana, tarjetas, nombreArchivo, descargar: false,
    });
  };

  const descargarPDF = () => {
    const mesCrudo = lunes.toLocaleDateString("es-MX", { month: "long" });
    const mesNombre =
      mesCrudo.charAt(0).toUpperCase() + mesCrudo.slice(1).toLowerCase();
    const semana = numeroDeSemana(lunes);
    const mesAnio =
      String(lunes.getMonth() + 1).padStart(2, "0") + lunes.getFullYear();
    const nombreArchivo = `A-SEMANA${semana}-${mesAnio}`;

    const tarjetas = [];
    semanales.forEach((c) => {
      const filasDias = DIAS_PDF.map((nombreDia, i) => {
        const esDomingo = i === DIA_DESCANSO;
        const dia = obtenerDia(c.id, i);
        const fecha = fechaLarga(fechasSemana[i]);
        let clase = "";
        let texto = "";
        if (esDomingo) {
          clase = "descanso";
          texto = "Descanso";
        } else if (dia.estado === "A") {
          clase = "asistio";
          texto = "A";
        } else if (dia.estado === "F") {
          clase = "falta";
          texto = "FALTA";
        } else if (dia.estado === "I") {
          clase = "inhabil";
          texto = "DÍA INHÁBIL";
        } else {
          clase = "sin";
          texto = "SIN ASISTENCIA";
        }
        return `<tr class="${esDomingo ? "fila-domingo" : ""}">
          ${i === 0 ? `<td class="nombre" rowspan="${DIAS_PDF.length}">${c.puesto ? `${c.nombre}<br>(${c.puesto.toUpperCase()})` : c.nombre}</td>` : ""}
          <td class="dia">${nombreDia}</td>
          <td class="fecha">${fecha}</td>
          <td class="estado ${clase}">${texto}</td>
        </tr>`;
      }).join("");

      const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const observaciones = [
        extrasTexto(c.id),
        obsSemana(c.id),
        ...DIAS_PDF.map((_, i) => obtenerDia(c.id, i).observaciones)
      ]
        .filter(Boolean)
        .map(esc)
        .join(" · ");

      tarjetas.push(`
        <table class="tarjeta">
          <tr class="encabezado">
            <th class="mes">${mesNombre}</th>
            <th>ASISTENCIAS SEMANA:</th>
            <th class="centrado">${semana}</th>
            <th class="centrado">ASISTENCIA</th>
          </tr>
          ${filasDias}
          <tr class="fila-obs">
            <td class="obs-label">Observaciones:</td>
            <td class="obs-texto" colspan="3">${observaciones}</td>
          </tr>
        </table>`);
    });

    // 6 tarjetas por hoja (3 filas × 2 columnas) en carta vertical
    const hojas = [];
    for (let i = 0; i < tarjetas.length; i += 6) hojas.push(tarjetas.slice(i, i + 6).join(""));

    // las tarjetas no llevan renglones alternos: cada celda tiene su color (A / F / descanso)
    abrirDocPDF({
      nombre: nombreArchivo,
      hoja: "vertical",
      css: `
        body{padding:8mm 9mm !important;}
        .top{padding-bottom:5px;margin-bottom:8px;border-bottom-color:#8F1D2C}
        .top img{height:40px}
        .top h1{font-size:19px;margin-bottom:1px}
        .top p{margin:0;font-size:9.5px;line-height:1.35}
        .hoja{display:grid;grid-template-columns:1fr 1fr;gap:16px 14px;break-after:page;page-break-after:always;}
        .hoja:last-child{break-after:auto;page-break-after:auto;}
        table.tarjeta{border-collapse:collapse;width:100%;border:1px solid #e0e0e0;break-inside:avoid;page-break-inside:avoid;font-size:10.5px;line-height:1.2;}
        table.tarjeta tbody tr td,table.tarjeta th{border:0.5px solid #e8e8e8;padding:5px 6px;background:#fff;}
        table.tarjeta tr.encabezado th{background:#8F1D2C;color:#fff;border-color:#8F1D2C;font-weight:700;text-align:left;padding:6px 6px;font-family:'Space Mono',monospace;letter-spacing:.2px;font-size:9px;}
        table.tarjeta tr.encabezado th.centrado{text-align:center;}
        table.tarjeta tr.encabezado th.mes{font-size:11px;letter-spacing:.5px;text-align:center;}
        table.tarjeta td.nombre{background:#f0f0f0;font-weight:700;text-align:center;vertical-align:middle;width:26%;border-right:2px solid #8F1D2C;font-family:'Space Mono',monospace;font-size:9.5px;}
        .dia{text-transform:capitalize;width:18%;color:#444;background:#e3e3e3;}
        .fecha{text-align:center;width:24%;color:#555;font-family:'Roboto Mono',monospace;font-size:10px;}
        .estado{text-align:center;font-weight:800;width:22%;}
        table.tarjeta td.estado.asistio{background:#dff0d8;color:#1a7f37;}
        table.tarjeta td.estado.falta{background:#fde8e8;color:#c62828;font-size:9.5px;letter-spacing:.3px;}
        table.tarjeta td.estado.inhabil{background:#e9edf2;color:#4a5866;font-size:8px;letter-spacing:.2px;}
        table.tarjeta td.estado.sin{background:#f4f4f4;color:#9a9a9a;font-weight:700;font-size:8px;letter-spacing:.2px;}
        table.tarjeta tr.fila-domingo td{background:#eef2f7;color:#4a6fa5;}
        table.tarjeta tr.fila-domingo td.estado{background:#eef2f7;font-weight:700;color:#4a6fa5;}
        table.tarjeta td.obs-label{background:#f0f0f0;font-weight:700;text-align:center;font-family:'Space Mono',monospace;font-size:9px;border-right:2px solid #8F1D2C;}
        .obs-texto{font-weight:500;text-align:center;padding:7px 6px;color:#444;font-family:'Roboto Mono',monospace;font-size:9.5px;}`,
      cuerpo: `${encabezadoDoc("Lista de Asistencia", [`${mesNombre} · Semana ${semana} · ${lunes.getFullYear()}`, "Generado: " + hoyMX()])}
        ${hojas.map((h) => `<div class="hoja">${h}</div>`).join("")}`
    });
  };

  // ==========================
  // ESTILOS
  // ==========================

  const celda = {
    borderBottom: "1px solid #eee",
    padding: "14px 8px",
    textAlign: "center",
    verticalAlign: "middle"
  };

  const encabezado = {
    padding: "14px 8px",
    textAlign: "center",
    background: VINO,
    color: "#fff",
    fontWeight: "700",
    fontSize: "13px",
    letterSpacing: "0.5px"
  };

  const botonEstado = (estado, descanso) => ({
    width: "42px",
    height: "42px",
    border: "none",
    borderRadius: "50%",
    cursor: "pointer",
    fontWeight: "bold",
    fontSize: "17px",
    color: estado === "" ? "#bbb" : "#fff",
    background:
      estado === "A"
        ? VERDE
        : estado === "F"
        ? ROJO
        : estado === "I"
        ? INHABIL
        : descanso
        ? "#e4e4e4"
        : "#f0f0f0",
    transition: ".2s",
    boxShadow: estado !== "" ? "0 2px 6px rgba(0,0,0,.18)" : "none"
  });

  const input = {
    width: "100%",
    padding: "13px 15px",
    borderRadius: 0,
    border: "2px solid #222",
    fontSize: "14px",
    boxSizing: "border-box",
    fontFamily: "inherit",
    textAlign: "center"
  };


  const flecha = {
    background: VINO,
    color: "#fff",
    border: "none",
    borderRadius: 0,
    width: "42px",
    height: "42px",
    cursor: "pointer",
    fontSize: "17px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  };

  const chip = (color, fondo) => ({
    display: "inline-block",
    padding: "4px 12px",
    borderRadius: 0,
    fontSize: "12px",
    fontWeight: "600",
    color: color,
    background: fondo,
    margin: "2px"
  });

  return (
    <Layout>

      <div className="ventas-layout" style={{ gridTemplateColumns: "1fr" }}>

        <div className="ventas-container">

          {/* ENCABEZADO: título a la izquierda y las pestañas a su lado */}
          <div className="panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "20px",
                flexWrap: "wrap"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
                <img src={logo} alt="MAQSISTEM" style={{ width: "70px" }} />
                <h2 style={{ margin: 0, fontFamily: "'Montserrat',sans-serif", fontWeight: 800, fontSize: 24 }}>Lista de Asistencia</h2>
              </div>
              <div className="seg-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={pestana === "semanal"} className={"seg-tab" + (pestana === "semanal" ? " activa" : "")} onClick={() => setPestana("semanal")}>
                  Semanal
                </button>
                <button type="button" role="tab" aria-selected={pestana === "quincenal"} className={"seg-tab" + (pestana === "quincenal" ? " activa" : "")} onClick={() => setPestana("quincenal")}>
                  Quincenal
                </button>
                <button type="button" role="tab" aria-selected={pestana === "externo"} className={"seg-tab" + (pestana === "externo" ? " activa" : "")} onClick={() => setPestana("externo")}>
                  Personal externo
                </button>
                <button type="button" role="tab" aria-selected={pestana === "historial"} className={"seg-tab" + (pestana === "historial" ? " activa" : "")} onClick={() => setPestana("historial")}>
                  Historial
                </button>
              </div>
            </div>
          </div>

          {/* BOTONES DE ACCIÓN */}
          <div className="panel sin-tarjeta asis-acciones" style={{ minHeight: 0, padding: "0 20px 12px", marginTop: "-16px", marginBottom: "-6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {/* en la esquina: dar de alta un colaborador y los Reportes de Operación que llenan los operadores desde el QR */}
            <div style={{ marginLeft: "auto", display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button className="btn-sys btn-excel" style={BOTON_ACCION} onClick={() => { setNuevoTipo(pestana === "quincenal" ? "oficina" : "operativo"); setAltaAbierta(true); }}>
                <IconoMas />Agregar colaborador
              </button>
              <button className="btn-sys" style={BOTON_ACCION} onClick={() => setListaAbierta(true)}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" /></svg>
                Colaboradores
                <span className="asis-contador" style={{ background: "#111", color: "#fff", fontSize: "12px", lineHeight: 1, padding: "4px 7px", marginLeft: "2px" }}>
                  {colaboradores.filter((c) => !c.baja).length}
                </span>
              </button>
              <button
                className={"btn-sys " + (pestana === "reportes" ? "btn-activo" : "btn-pdf")}
                style={BOTON_ACCION}
                onClick={() => setPestana("reportes")}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z" /></svg>
                Reportes de operador
              </button>
            </div>
            </div>
          </div>

          {pestana === "quincenal" && (
            <AsistenciaQuincenal colaboradores={deOficina} registros={registros} setRegistros={setRegistros} />
          )}

          {pestana === "externo" && <AsistenciaExterna />}

          {pestana === "reportes" && (
            <ReportesOperador
              registrosQR={registrosQR}
              esAdmin={esAdminReal}
              onCambio={(semana, colab, dia, reporte) =>
                setRegistrosQR((prev) => {
                  const copia = JSON.parse(JSON.stringify(prev));
                  const reg = copia?.[semana]?.[colab]?.[dia];
                  if (reg) {
                    if (reporte) reg.reporte = reporte;
                    else delete reg.reporte;
                  }
                  return copia;
                })
              }
            />
          )}

          {pestana === "historial" && (
            <HistorialAsistencias
              colaboradores={colaboradores}
              registros={registros}
              onAbrirSemana={(l) => {
                setLunes(lunesDeLaSemana(l));
                setPestana("semanal");
                window.scrollTo(0, 0);
              }}
            />
          )}

          {pestana === "semanal" && (
            <>

              {/* NAVEGACION */}
              <div className="panel">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "18px",
                    flexWrap: "wrap",
                    marginBottom: "18px"
                  }}
                >
                  <button className="asis-flecha" style={flecha} onClick={() => cambiarSemana(-1)} aria-label="Semana anterior">←</button>

                  <div className="asis-semana" style={{ textAlign: "center", minWidth: "210px" }}>
                    <h3 className="no-counter" style={{ margin: 0, color: VINO, fontSize: "26px", textAlign: "center" }}>
                      Semana {numeroDeSemana(lunes)} · {lunes.getFullYear()}
                    </h3>
                    <small style={{ color: "#888" }}>
                      Del {formatoCorto(fechasSemana[0])} al {formatoCorto(fechasSemana[6])}
                    </small>
                  </div>

                  <button className="asis-flecha" style={flecha} onClick={() => cambiarSemana(1)} aria-label="Semana siguiente">→</button>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                    marginBottom: "20px"
                  }}
                >
                  <button
                    className="btn-sys"
                    onClick={() => setLunes(lunesDeLaSemana(new Date()))}
                    style={{
                      background: "#e8e8e8",
                      color: "#333",
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "11px 22px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    Semana actual
                  </button>

                  <button
                    className="btn-sys btn-excel"
                    onClick={descargarExcel}
                    style={{
                      background: VERDE,
                      color: "#fff",
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "11px 26px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    Excel
                  </button>

                  <button
                    className="btn-sys btn-pdf"
                    onClick={descargarPDF}
                    style={{
                      background: VINO,
                      color: "#fff",
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "11px 26px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    PDF
                  </button>

                  <button
                    className="btn-sys"
                    onClick={() => setHojaFirmas(true)}
                    title="Hoja de la semana para imprimir y que cada trabajador firme"
                    style={{
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "11px 18px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    <IconoFirmaLinea size={18} style={{ marginRight: 8 }} />Hoja de asistencia para firma
                  </button>

                  <button
                    className="btn-sys btn-word"
                    onClick={() => setEnviarCorreo(true)}
                    style={{
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "11px 22px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    ✉ Enviar por correo
                  </button>
                </div>

                <p
                  style={{
                    color: "#999",
                    fontSize: "12.5px",
                    textAlign: "center",
                    marginBottom: "22px",
                    lineHeight: "1.7"
                  }}
                >
                  Jornada de 8:00 a 18:00 con comida de 13:00 a 14:00 · Domingo de
                  descanso
                  <br />
                  Un clic marca asistencia, dos marcan falta, tres limpian la celda
                </p>

                {(() => {
                  const conQR = semanales.flatMap((c) => DIAS.map((_, i) => ({ id: c.id, nombre: c.nombre, i, r: qrDe(c.id, i) })));
                  // "Confirmar todos" no toca lo que pidió corrección: eso lo ajusta un administrador uno por uno
                  const pendientes = conQR.filter((x) => pendienteQR(x.r) && !pideCorreccion(x.r));
                  const solicitudes = conQR.filter((x) => pideCorreccion(x.r)).map((x) => ({ nombre: x.nombre, dia: DIAS[x.i].toLowerCase() }));
                  return (
                    <AvisoPendientesQR
                      pendientes={pendientes.length}
                      solicitudes={solicitudes}
                      esAdmin={esAdminReal}
                      nipGeneral={NIP_GENERAL_QR}
                      onConfirmarTodos={() => {
                        if (window.confirm(`Se confirmarán ${pendientes.length} día(s) marcados por QR: quedan como "Asistió" con su entrada y salida.\n\n¿Continuar?`)) confirmarQR(pendientes);
                      }}
                    />
                  );
                })()}

                {semanales.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "50px 20px",
                      color: "#aaa",
                      border: "2px dashed #eee",
                      borderRadius: 0
                    }}
                  >
                    Aún no hay personal operativo. Agrégalo con "Agregar colaborador" (los de oficina salen en Quincenal).
                  </div>
                ) : (
                  <div
                    style={{
                      overflowX: "auto",
                      borderRadius: 0,
                      border: "1px solid #eee",
                      boxShadow: "0 2px 10px rgba(0,0,0,.05)"
                    }}
                  >
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "13px",
                        minWidth: "980px"
                      }}
                    >
                      <thead>
                        <tr>
                          <th
                            style={{
                              ...encabezado,
                              textAlign: "left",
                              paddingLeft: "20px",
                              minWidth: "200px"
                            }}
                          >
                            COLABORADOR
                          </th>

                          {DIAS.map((nombreDia, i) => (
                            <th
                              key={i}
                              style={{
                                ...encabezado,
                                background:
                                  i === DIA_DESCANSO ? "#5a5a5a" : VINO,
                                minWidth: "88px"
                              }}
                            >
                              {nombreDia.slice(0, 3).toUpperCase()}
                              <br />
                              <small style={{ fontWeight: "400", opacity: ".85" }}>
                                {formatoCorto(fechasSemana[i])}
                              </small>
                            </th>
                          ))}

                          <th style={{ ...encabezado, background: "#2b2b2b", minWidth: "130px" }}>
                            RESUMEN
                          </th>

                          <th style={{ ...encabezado, background: "#2b2b2b", width: "60px" }}></th>
                        </tr>
                      </thead>

                      <tbody>
                        <tr style={{ display: "none" }}><td><style>{`.fila-asis > td { transition: background-color .18s ease, box-shadow .22s ease; } .fila-asis.sel > td { background-color: #fff0b8 !important; } .fila-asis.sel > td:first-child { box-shadow: inset 6px 0 0 var(--acento, #8F1D2C); } .fila-asis:hover > td { background-color: #fff5cf !important; box-shadow: inset 0 2px 0 #111, inset 0 -2px 0 #111; } .fila-asis:hover > td:first-child { box-shadow: inset 6px 0 0 var(--acento, #8F1D2C), inset 0 2px 0 #111, inset 0 -2px 0 #111; }`}</style></td></tr>
                        {semanales.map((c, fila) => {
                          const r = resumenColaborador(c.id);

                          return (
                            <tr
                              key={c.id}
                              className={"fila-asis" + (filaSel === c.id ? " sel" : "")}
                              onClick={() => setFilaSel(c.id)}
                              style={{
                                background: fila % 2 === 0 ? "#fff" : "#fbfbfb",
                                opacity: c.baja ? 0.55 : 1
                              }}
                            >
                              <td
                                className="celda-editable"
                                title="Clic para editar nombre y puesto"
                                tabIndex={0}
                                aria-label={"Editar " + c.nombre}
                                onClick={(e) => {
                                  // los botones de adentro (dar de baja, observaciones, usuario) hacen lo suyo
                                  if (e.target.closest("button, a, input, select, textarea")) return;
                                  setEditando({ id: c.id, nombre: c.nombre, puesto: c.puesto || "", esOperador: c.esOperador === true, usuarioQR: c.usuarioQR || "", auto: !!c.asistenciaAuto });
                                }}
                                onKeyDown={(e) => {
                                  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                                  e.preventDefault();
                                  setEditando({ id: c.id, nombre: c.nombre, puesto: c.puesto || "", esOperador: c.esOperador === true, usuarioQR: c.usuarioQR || "", auto: !!c.asistenciaAuto });
                                }}
                                style={{
                                  ...celda,
                                  textAlign: "left",
                                  paddingLeft: "20px",
                                  cursor: "pointer"
                                }}
                              >
                                <strong
                                  style={{
                                    fontSize: "14px",
                                    textDecoration: c.baja ? "line-through" : "none"
                                  }}
                                >
                                  {c.nombre}
                                </strong>
                                {c.baja && (
                                  <span
                                    style={{
                                      marginLeft: "8px",
                                      fontSize: "10px",
                                      fontWeight: "700",
                                      color: ROJO,
                                      background: "#fdeaec",
                                      padding: "2px 7px",
                                      borderRadius: 0
                                    }}
                                  >
                                    DE BAJA
                                  </span>
                                )}
                                {c.asistenciaAuto && !c.baja && (
                                  <span title="Su asistencia se registra sola (L-V 8:00 AM a 6:00 PM, sáb. 8:00 AM a 1:00 PM)" style={{ marginLeft: "8px", fontSize: "10px", fontWeight: "800", color: "#1d4f91", background: "#e8f0fb", padding: "2px 7px", borderRadius: 0, whiteSpace: "nowrap" }}>
                                    AUTOMÁTICA
                                  </span>
                                )}
                                <br />
                                <small style={{ color: "#999" }}>{c.puesto}</small>
                                {(c.esOperador === true || pareceOperador(c.puesto)) && !c.baja && (
                                  <>
                                    <br />
                                    <EtiquetaUsuarioQR
                                      c={c}
                                      nipPropio={conNipPropio.includes(c.id)}
                                      nipGeneral={NIP_GENERAL_QR}
                                      onClick={() => setEditando({ id: c.id, nombre: c.nombre, puesto: c.puesto || "", esOperador: true, usuarioQR: c.usuarioQR || sugerirUsuario(c.nombre), auto: !!c.asistenciaAuto })}
                                    />
                                  </>
                                )}
                                <br />
                                <button
                                  className={"btn-baja" + (c.baja ? " reactivar" : "")}
                                  onClick={() => toggleBaja(c.id)}
                                  style={{
                                    marginTop: "4px",
                                    background: "transparent",
                                    border: "none",
                                    color: c.baja ? VERDE : "#999",
                                    fontSize: "11px",
                                    fontWeight: "600",
                                    cursor: "pointer",
                                    textDecoration: "underline",
                                    padding: 0
                                  }}
                                >
                                  {c.baja ? "Reactivar" : "Dar de baja"}
                                </button>
                                <br />
                                <button
                                  className={"btn-obs" + (tieneObs(c.id) ? " con" : "")}
                                  onClick={() => abrirObs(c)}
                                  style={{
                                    marginTop: "6px",
                                    background: tieneObs(c.id) ? "#fff6d8" : "#f1f1f1",
                                    border: "1px solid " + (tieneObs(c.id) ? "#e6c85a" : "#e0e0e0"),
                                    color: tieneObs(c.id) ? "#8a6d00" : "#555",
                                    fontSize: "12px",
                                    fontWeight: "700",
                                    cursor: "pointer",
                                    borderRadius: 0,
                                    padding: "5px 11px"
                                  }}
                                >
                                  <IconoNotaLinea size={15} style={{ marginRight: 6 }} />Observaciones{tieneObs(c.id) ? " ●" : ""}
                                </button>
                              </td>

                              {DIAS.map((_, i) => {
                                const dia = obtenerDia(c.id, i);
                                const qr = qrDe(c.id, i);
                                const extras = extrasDelDia(dia, i);
                                const descanso = i === DIA_DESCANSO;
                                const esHoy = esMismoDia(fechasSemana[i], hoy);

                                return (
                                  <td
                                    key={i}
                                    style={{
                                      ...celda,
                                      background: descanso
                                        ? "#f7f7f7"
                                        : esHoy
                                        ? "#fff8f9"
                                        : "transparent"
                                    }}
                                  >
                                    <button
                                      style={botonEstado(dia.estado, descanso)}
                                      onClick={() => ciclarEstado(c.id, i)}
                                      title={
                                        dia.estado === "I"
                                          ? "Día inhábil (no cuenta como falta) · clic para quitarlo"
                                          : descanso
                                          ? "Domingo de descanso · marcar solo si trabajó"
                                          : "Clic para cambiar"
                                      }
                                    >
                                      {dia.estado === "A"
                                        ? "✓"
                                        : dia.estado === "F"
                                        ? "✕"
                                        : dia.estado === "I"
                                        ? <span style={{ fontSize: "10px", letterSpacing: ".5px" }}>INH</span>
                                        : descanso
                                        ? "D"
                                        : "—"}
                                    </button>

                                    <div style={{ marginTop: "6px" }}>
                                      <button
                                        onClick={() =>
                                          setDetalle({ colaborador: c, indiceDia: i })
                                        }
                                        style={{
                                          border: "none",
                                          background: "transparent",
                                          color: "#bbb",
                                          cursor: "pointer",
                                          fontSize: "11px"
                                        }}
                                      >
                                        detalle
                                      </button>
                                    </div>

                                    <CeldaQR
                                      r={qr}
                                      esAdmin={esAdminReal}
                                      onAbrir={() => setDetalleQR({ c, i })}
                                      onConfirmar={() => confirmarQR([{ id: c.id, i, r: qr }])}
                                      onIncorrecto={() => incorrectoQR(c, i)}
                                      onBorrar={() => borrarQR(c, i)}
                                      onReiniciar={esHoyQR(i) ? () => reiniciarQR(c, i) : undefined}
                                    />

                                    {extras > 0 && (
                                      <div
                                        style={{
                                          fontSize: "10.5px",
                                          color: VERDE,
                                          fontWeight: "700",
                                          marginTop: "2px"
                                        }}
                                      >
                                        +{minutosATexto(extras)}
                                      </div>
                                    )}

                                    {dia.observaciones && (
                                      <div style={{ fontSize: "11px", marginTop: "3px", opacity: 0.75 }} title="Tiene observaciones">
                                        <IconoNotaLinea size={13} />
                                      </div>
                                    )}
                                  </td>
                                );
                              })}

                              <td style={celda}>
                                <div>
                                  <span className="asis-cnt ok" style={chip(VERDE, "#e8f5e9")}>
                                    {r.asistencias} asist.
                                  </span>
                                </div>
                                <div>
                                  <span className="asis-cnt falta" style={chip(ROJO, "#fdeaec")}>
                                    {r.faltas} faltas
                                  </span>
                                </div>
                                {r.extras > 0 && (
                                  <div>
                                    <span style={chip("#8a6d00", "#fff6d8")}>
                                      +{minutosATexto(r.extras)}
                                    </span>
                                  </div>
                                )}
                              </td>

                              <td style={celda}>
                                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                                  {(() => {
                                    // lápiz: abre la asistencia de la persona (todos los días de la semana) para modificarla
                                    const iHoy = fechasSemana.findIndex((f) => esMismoDia(f, hoy));
                                    const qrHoy = iHoy >= 0 ? qrDe(c.id, iHoy) : null;
                                    const sinMarcar = iHoy >= 0 && esAdminReal && marcaQR(c) && obtenerDia(c.id, iHoy).estado !== "F" && !qrHoy?.confirmado && (!qrHoy?.entrada || !qrHoy?.salida);
                                    return (
                                      <button
                                        type="button"
                                        className="btn-lapiz-asist"
                                        onClick={() => setDetalle({ colaborador: c, indiceDia: iHoy >= 0 ? iHoy : 0 })}
                                        title={sinMarcar ? (!qrHoy?.entrada ? "Hoy no marcó su entrada: clic para registrarla a mano" : "Hoy no marcó su salida: clic para registrarla a mano") : "Modificar asistencias, horas y observaciones"}
                                        aria-label={"Modificar asistencias de " + c.nombre}
                                        style={{
                                          position: "relative",
                                          width: "30px",
                                          height: "30px",
                                          boxSizing: "border-box",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          justifyContent: "center",
                                          padding: 0,
                                          borderRadius: "4px",
                                          border: "2px solid " + (sinMarcar ? "#1d4f91" : "#333"),
                                          background: sinMarcar ? "#e8f0fb" : "#f0f0f0",
                                          color: sinMarcar ? "#1d4f91" : "#333",
                                          boxShadow: "2px 2px 0 " + (sinMarcar ? "#1d4f91" : "#333"),
                                          cursor: "pointer"
                                        }}
                                      >
                                        <IconoLapiz width={15} height={15} />
                                        {sinMarcar && (
                                          <span aria-hidden="true" style={{ position: "absolute", top: "-6px", right: "-6px", width: "11px", height: "11px", borderRadius: "50%", background: "#e0a800", border: "2px solid #fff" }} />
                                        )}
                                      </button>
                                    );
                                  })()}
                                  <DeleteButton
                                    size="sm"
                                    title="Eliminar colaborador"
                                    onConfirm={() => eliminarColaborador(c.id)}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

            </>
          )}

        </div>

      </div>

      {detalleQR && qrDe(detalleQR.c.id, detalleQR.i) && (
        <DetalleQR
          key={detalleQR.c.id + "-" + detalleQR.i}
          c={detalleQR.c}
          i={detalleQR.i}
          fecha={formatoCorto(fechasSemana[detalleQR.i])}
          r={qrDe(detalleQR.c.id, detalleQR.i)}
          manual={obtenerDia(detalleQR.c.id, detalleQR.i)}
          esAdmin={esAdminReal}
          onConfirmar={(horas) => { confirmarQR([{ id: detalleQR.c.id, i: detalleQR.i, r: horas }]); setDetalleQR(null); }}
          onBorrar={() => borrarQR(detalleQR.c, detalleQR.i)}
          onReiniciar={esHoyQR(detalleQR.i) ? () => reiniciarQR(detalleQR.c, detalleQR.i) : undefined}
          onCerrar={() => setDetalleQR(null)}
        />
      )}

      {/* OBSERVACIONES DEL EMPLEADO (SEMANA) */}
      {editando && (
        <div
          onClick={() => setEditando(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 0,
              padding: "30px",
              width: "100%",
              maxWidth: "460px",
              boxShadow: "0 20px 60px rgba(0,0,0,.3)"
            }}
          >
            <h3 style={{ marginBottom: "18px" }}>Editar colaborador</h3>
            <label style={{ fontWeight: "600", fontSize: "13px", color: "#777", display: "block" }}>Nombre</label>
            <input
              autoFocus
              value={editando.nombre}
              onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && guardarEdicion()}
              style={{ ...input, marginTop: "6px", marginBottom: "14px", textAlign: "left" }}
            />
            <label style={{ fontWeight: "600", fontSize: "13px", color: "#777", display: "block" }}>Puesto</label>
            <input
              value={editando.puesto}
              onChange={(e) => setEditando({ ...editando, puesto: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && guardarEdicion()}
              style={{ ...input, marginTop: "6px", marginBottom: "10px", textAlign: "left" }}
            />
            <PuestosRapidos
              valor={editando.puesto}
              existentes={colaboradores.map((c) => c.puesto)}
              onElegir={(p) => setEditando({ ...editando, puesto: p })}
            />
            <div style={{ borderTop: "1px solid #eee", marginTop: "14px", paddingTop: "12px" }}>
              <CampoOperador
                esOperador={editando.esOperador}
                usuario={editando.usuarioQR}
                nombre={editando.nombre}
                onCambio={(v) => setEditando({ ...editando, ...v })}
              />
            </div>
            <label style={{ display: "flex", gap: "10px", alignItems: "flex-start", borderTop: "1px solid #eee", marginTop: "14px", paddingTop: "12px", cursor: "pointer", textAlign: "left" }}>
              <input type="checkbox" checked={!!editando.auto} onChange={(e) => setEditando({ ...editando, auto: e.target.checked })} style={{ width: "18px", height: "18px", marginTop: "2px", flex: "0 0 auto" }} />
              <span>
                <b>Registrar su asistencia en automático</b>
                <br />
                <small style={{ color: "#666" }}>Lunes a viernes de 8:00 AM a 6:00 PM, sábado de 8:00 AM a 1:00 PM, comida de 1:00 a 2:00 PM. Se llena sola cada día; si falta o llega a otra hora lo cambias tú. Las horas extras las pones tú.</small>
              </span>
            </label>
            <p style={{ color: "#999", fontSize: "12.5px", marginTop: "10px" }}>
              Su historial de asistencias se conserva; solo cambia cómo aparece.
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
              <button
                onClick={() => setEditando(null)}
                style={{ padding: "11px 22px", border: "2px solid #111", borderRadius: 0, background: "#e8e8e8", color: "#333", fontWeight: 700, cursor: "pointer", fontFamily:"'Montserrat',sans-serif" }}
              >
                Cancelar
              </button>
              <button
                onClick={guardarEdicion}
                style={{ padding: "11px 22px", border: "2px solid #111", borderRadius: 0, background: VINO, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily:"'Montserrat',sans-serif" }}
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {listaAbierta && (
        <ListaColaboradores
          colaboradores={colaboradores}
          guardarColaboradores={guardarColaboradores}
          conNipPropio={conNipPropio}
          onNipCambiado={(id, tiene) => setConNipPropio((l) => (tiene ? [...new Set([...l, id])] : l.filter((x) => x !== id)))}
          onCerrar={() => setListaAbierta(false)}
        />
      )}

      {altaAbierta && (
        <div
          onClick={cerrarAlta}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            role="dialog"
            aria-label="Agregar colaborador"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === "Escape") cerrarAlta(); }}
            style={{
              background: "#fff",
              borderRadius: 0,
              border: "2px solid #111",
              padding: "30px",
              width: "100%",
              maxWidth: "760px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "6px 6px 0 #111"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" }}>
              <h3 style={{ margin: 0 }}>Agregar colaborador</h3>
              <button type="button" onClick={cerrarAlta} aria-label="Cerrar" style={{ background: "none", border: "none", fontSize: "22px", cursor: "pointer", lineHeight: 1 }}>✕</button>
            </div>
                <div
                  style={{
                    display: "flex",
                    gap: "12px",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    maxWidth: "760px",
                    margin: "0 auto"
                  }}
                >
                  <input
                    autoFocus
                    placeholder="Nombre completo"
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    style={{ ...input, flex: "1 1 260px" }}
                  />

                  <input
                    placeholder="Puesto (ej. Operador)"
                    value={nuevoPuesto}
                    onChange={(e) => setNuevoPuesto(e.target.value)}
                    style={{ ...input, flex: "1 1 220px" }}
                  />

                  <button
                    className="btn-sys"
                    onClick={agregarColaborador}
                    style={{
                      background: VERDE,
                      color: "#fff",
                      border: "2px solid #111",
                      borderRadius: 0,
                      padding: "13px 30px",
                      cursor: "pointer",
                      fontWeight: "800",
                      fontSize: "14px",
                      whiteSpace: "nowrap",
                      fontFamily: "'Montserrat',sans-serif"
                    }}
                  >
                    <IconoMas />Agregar
                  </button>

                  <PuestosRapidos
                    valor={nuevoPuesto}
                    existentes={colaboradores.map((c) => c.puesto)}
                    onElegir={setNuevoPuesto}
                  />

                  <div style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", flexWrap: "wrap", margin: "4px 0 12px" }}>
                    <b style={{ fontSize: "13.5px" }}>Tipo de empleado:</b>
                    {[["operativo", "Operativo · semanal"], ["oficina", "Oficina · quincenal"]].map(([v, txt]) => (
                      <button key={v} type="button" className={"btn-sys" + (nuevoTipo === v ? " btn-activo" : "")} style={{ padding: "6px 12px", fontSize: "13px" }} onClick={() => setNuevoTipo(v)}>
                        {nuevoTipo === v ? "✓ " : ""}{txt}
                      </button>
                    ))}
                  </div>
                  <CampoOperador
                    esOperador={nuevoOperador.esOperador}
                    usuario={nuevoOperador.usuarioQR}
                    nombre={nuevoNombre}
                    onCambio={setNuevoOperador}
                  />
                </div>
          </div>
        </div>
      )}

      {hojaFirmas && (
        <HojaFirmasModal
          lista={semanales}
          colaboradores={colaboradores}
          guardarColaboradores={guardarColaboradores}
          lunes={lunes}
          semana={numeroDeSemana(lunes)}
          onCerrar={() => setHojaFirmas(false)}
        />
      )}

      {obsModal && (
        <div
          onClick={() => setObsModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 0,
              padding: "30px",
              width: "100%",
              maxWidth: "520px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 60px rgba(0,0,0,.3)"
            }}
          >
            <h3 style={{ marginBottom: "2px" }}>Observaciones · {obsModal.nombre}</h3>
            <p style={{ color: "#999", marginBottom: "18px", fontSize: "14px" }}>
              Semana {numeroDeSemana(lunes)} · Del {formatoCorto(fechasSemana[0])} al {formatoCorto(fechasSemana[6])}
            </p>

            {(() => {
              const lista = extrasPorDia(obsModal.id);
              const total = lista.reduce((s, d) => s + d.min, 0);
              return (
                <div
                  style={{
                    background: lista.length ? "#fff6d8" : "#f6f6f6",
                    border: "1px solid " + (lista.length ? "#e6c85a" : "#e6e6e6"),
                    borderRadius: 0,
                    padding: "12px 14px",
                    marginBottom: "16px",
                    fontSize: "13.5px"
                  }}
                >
                  <strong style={{ color: lista.length ? "#8a6d00" : "#777" }}>
                    Horas extra de la semana
                  </strong>
                  {lista.length === 0 ? (
                    <div style={{ color: "#888", marginTop: "4px" }}>
                      Sin horas extra. Se ponen a mano: en cada día toca <em>detalle</em> y escribe sus horas extras.
                    </div>
                  ) : (
                    <>
                      {lista.map((d) => (
                        <div key={d.i} style={{ marginTop: "4px" }}>
                          {d.nombreDia} {formatoCorto(fechasSemana[d.i])}: <strong>+{minutosATexto(d.min)}</strong>
                        </div>
                      ))}
                      <div style={{ marginTop: "6px", fontWeight: 700 }}>Total: {minutosATexto(total)}</div>
                      <div style={{ marginTop: "4px", color: "#8a6d00", fontSize: "12px" }}>
                        Esto sale automáticamente en el campo Observaciones del PDF.
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            <label style={{ fontWeight: "600", fontSize: "13px", color: "#777", display: "block" }}>
              Tus observaciones de la semana
            </label>
            <AreaObservaciones
              key={obsModal.id}
              inicial={obsTexto}
              onTexto={(t) => { obsRef.current = t; }}
              estilo={{ ...input, marginTop: "6px", minHeight: "110px", resize: "vertical", textAlign: "left" }}
            />

            {DIAS.some((_, i) => obtenerDia(obsModal.id, i).observaciones) && (
              <div style={{ marginTop: "12px", fontSize: "12.5px", color: "#666" }}>
                <strong>Notas por día (también salen en el PDF):</strong>
                {DIAS.map((nombreDia, i) => {
                  const t = obtenerDia(obsModal.id, i).observaciones;
                  return t ? (
                    <div key={i} style={{ marginTop: "3px" }}>
                      {nombreDia} {formatoCorto(fechasSemana[i])}: {t}
                    </div>
                  ) : null;
                })}
              </div>
            )}

            <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
              <button
                onClick={() => setObsModal(null)}
                style={{ flex: 1, background: "#eee", color: "#333", border: "none", borderRadius: 0, padding: "14px", cursor: "pointer", fontWeight: "700" }}
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  guardarObsSemana(obsModal.id, obsRef.current);
                  setObsModal(null);
                }}
                style={{ flex: 1, background: VINO, color: "#fff", border: "none", borderRadius: 0, padding: "14px", cursor: "pointer", fontWeight: "700" }}
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETALLE */}
      {detalle && (
        <div
          onClick={() => setDetalle(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px"
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 0,
              padding: "32px",
              width: "100%",
              maxWidth: "470px",
              maxHeight: "90vh",
              overflowY: "auto",
              textAlign: "center",
              boxShadow: "0 20px 60px rgba(0,0,0,.3)"
            }}
          >
            <h3 style={{ marginBottom: "4px" }}>{detalle.colaborador.nombre}</h3>
            <p style={{ color: "#999", marginBottom: "24px", fontSize: "14px" }}>
              {DIAS[detalle.indiceDia]} {formatoCorto(fechasSemana[detalle.indiceDia])}
              {detalle.indiceDia === DIA_DESCANSO && " · día de descanso"}
            </p>

            {/* cambiar de día sin cerrar: aquí se modifica toda la semana de la persona */}
            <div style={{ display: "flex", gap: "4px", margin: "-8px 0 22px" }}>
              {DIAS.map((d, k) => {
                const est = obtenerDia(detalle.colaborador.id, k).estado;
                const sel = k === detalle.indiceDia;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDetalle({ ...detalle, indiceDia: k })}
                    title={d + " " + formatoCorto(fechasSemana[k])}
                    aria-pressed={sel}
                    style={{ flex: 1, padding: "6px 0 5px", border: "2px solid " + (sel ? "#111" : "#ddd"), background: sel ? "#111" : "#fff", color: sel ? "#fff" : "#555", cursor: "pointer", fontWeight: 800, fontSize: "11.5px", borderRadius: 0, fontFamily: "inherit", lineHeight: 1.25 }}
                  >
                    {d.slice(0, 3)}
                    <br />
                    <span style={{ fontSize: "12px", color: sel ? "#fff" : est === "A" ? VERDE : est === "F" ? ROJO : est === "I" ? INHABIL : "#bbb" }}>
                      {est === "A" ? "✓" : est === "F" ? "✕" : est === "I" ? "INH" : "—"}
                    </span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const dia = obtenerDia(detalle.colaborador.id, detalle.indiceDia);
              const extras = extrasDelDia(dia, detalle.indiceDia);
              const descanso = detalle.indiceDia === DIA_DESCANSO;

              return (
                <>
                  <div style={{ display: "flex", gap: "8px", marginBottom: dia.estado === "I" ? "10px" : "22px", flexWrap: "wrap" }}>
                    {[
                      { valor: "A", texto: descanso ? "Trabajó" : "Asistió", color: VERDE },
                      { valor: "F", texto: "Falta", color: ROJO },
                      { valor: "I", texto: "Día inhábil", color: INHABIL },
                      { valor: "", texto: "Sin asistencia", color: "#aaa" }
                    ].map((op) => (
                      <button
                        key={op.valor}
                        onClick={() =>
                          actualizarDia(detalle.colaborador.id, detalle.indiceDia, {
                            estado: op.valor
                          })
                        }
                        style={{
                          flex: 1,
                          padding: "12px",
                          border: "none",
                          borderRadius: 0,
                          cursor: "pointer",
                          fontWeight: "600",
                          fontSize: "13px",
                          background: dia.estado === op.valor ? op.color : "#f2f2f2",
                          color: dia.estado === op.valor ? "#fff" : "#888"
                        }}
                      >
                        {op.texto}
                      </button>
                    ))}
                  </div>
                  {dia.estado === "I" && (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap", background: "#eef1f5", padding: "10px 12px", marginBottom: "22px", fontSize: "12.5px", color: "#4a5866" }}>
                      <span>Día inhábil (festivo o no laborable): no cuenta como falta ni como asistencia.</span>
                      <button
                        type="button"
                        onClick={() => {
                          const i = detalle.indiceDia;
                          const quienes = semanales.filter((c) => !c.baja);
                          if (!window.confirm(`¿Marcar el ${DIAS[i].toLowerCase()} ${formatoCorto(fechasSemana[i])} como día inhábil para los ${quienes.length} colaboradores de la semana? A quien ya tenga algo capturado ese día se le cambia.`)) return;
                          escribirSemana((semana) => {
                            quienes.forEach((c) => {
                              if (!semana[c.id]) semana[c.id] = {};
                              semana[c.id][i] = { ...DIA_VACIO, ...(semana[c.id][i] || {}), estado: "I", editado: true, auto: false };
                            });
                            return semana;
                          });
                        }}
                        style={{ border: "1px solid " + INHABIL, background: "#fff", color: INHABIL, fontWeight: "700", fontSize: "12.5px", padding: "7px 12px", cursor: "pointer", fontFamily: "inherit", borderRadius: 0 }}
                      >
                        Marcarlo inhábil a todos
                      </button>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: "12px", marginBottom: "20px" }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontWeight: "600", fontSize: "13px", color: "#777" }}>
                        Entrada
                      </label>
                      <input
                        type="time"
                        value={dia.entrada}
                        onChange={(e) =>
                          actualizarDia(detalle.colaborador.id, detalle.indiceDia, {
                            entrada: e.target.value
                          })
                        }
                        style={{ ...input, marginTop: "6px" }}
                      />
                    </div>

                    <div style={{ flex: 1 }}>
                      <label style={{ fontWeight: "600", fontSize: "13px", color: "#777" }}>
                        Salida
                      </label>
                      <input
                        type="time"
                        value={dia.salida}
                        onChange={(e) =>
                          actualizarDia(detalle.colaborador.id, detalle.indiceDia, {
                            salida: e.target.value
                          })
                        }
                        style={{ ...input, marginTop: "6px" }}
                      />
                    </div>
                  </div>

                  {esAdminReal && marcaQR(detalle.colaborador) && fechasSemana[detalle.indiceDia] <= hoy && (
                    <RegistroManualQR
                      key={detalle.colaborador.id + "-" + detalle.indiceDia + "-" + (qrDe(detalle.colaborador.id, detalle.indiceDia)?.entrada || "")}
                      r={qrDe(detalle.colaborador.id, detalle.indiceDia)}
                      esHoy={esHoyQR(detalle.indiceDia)}
                      onRegistrar={(tipo, hora, horo) => registrarManualQR(detalle.colaborador, detalle.indiceDia, tipo, hora, horo)}
                    />
                  )}

                  {(registrosQR?.[claveSemana]?.[detalle.colaborador.id]?.[detalle.indiceDia]?.marcas || []).length > 0 && (
                    <div style={{ background: "#e8f1fb", borderLeft: "4px solid #1565c0", padding: "10px 14px", marginBottom: "16px", fontSize: "13px", textAlign: "left" }}>
                      <div style={{ fontWeight: 800, color: "#1565c0", marginBottom: "4px" }}>Lo que marcó por QR (pestaña Por QR)</div>
                      {registrosQR[claveSemana][detalle.colaborador.id][detalle.indiceDia].marcas.map((m, k) => (
                        <div key={k} style={{ color: "#333" }}>
                          <b>{m.tipo === "entrada" ? "Entrada" : "Salida"} {hora12(m.hora)}</b> · {m.equipo}{m.horometro ? " · horómetro " + m.horometro : ""}{m.sinSenal && <span title="La marcó sin señal con la hora del celular; llegó después" style={{ marginLeft: 6, fontSize: 11, fontWeight: 800, color: "#8a6d00", background: "#fff6d8", border: "1px solid #e0c96a", padding: "0 6px" }}>📴 sin señal · llegó {hora12(m.llego)}</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  {dia.comidaInicio && dia.comidaFin && (
                    <div style={{ fontSize: "13px", color: "#555", margin: "-8px 0 16px" }}>
                      Comida: <b>{hora12(dia.comidaInicio)} a {hora12(dia.comidaFin)}</b>{dia.auto ? " · registrada en automático" : ""}
                    </div>
                  )}

                  {/* horas extras: SOLO a mano (ya no se calculan solas con la hora de salida) */}
                  <div style={{ background: extras > 0 ? "#e8f5e9" : "#f7f7f7", padding: "12px 14px", marginBottom: "20px", textAlign: "left" }}>
                    <div style={{ fontWeight: "600", fontSize: "13px", color: extras > 0 ? VERDE : "#777" }}>
                      Horas extras {extras > 0 ? `· ${minutosATexto(extras)}` : ""}
                    </div>
                    <div style={{ fontSize: "12px", color: "#888", margin: "2px 0 8px" }}>
                      {descanso ? "Domingo de descanso: si trabajó, pon aquí sus horas extras." : "Solo las que tú pongas; no se calculan solas."}
                    </div>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <input
                        type="number" min="0" max="24" inputMode="numeric" aria-label="Horas extras (horas)"
                        value={Math.floor((Number(dia.extrasMin) || 0) / 60) || ""}
                        placeholder="0"
                        onChange={(e) => actualizarDia(detalle.colaborador.id, detalle.indiceDia, { estado: dia.estado || "A", extrasMin: Math.max(0, Math.min(24, parseInt(e.target.value, 10) || 0)) * 60 + ((Number(dia.extrasMin) || 0) % 60) })}
                        style={{ ...input, width: "80px", padding: "8px 10px" }}
                      />
                      <span style={{ fontSize: "13px", color: "#555" }}>h</span>
                      <input
                        type="number" min="0" max="59" step="5" inputMode="numeric" aria-label="Horas extras (minutos)"
                        value={(Number(dia.extrasMin) || 0) % 60 || ""}
                        placeholder="0"
                        onChange={(e) => actualizarDia(detalle.colaborador.id, detalle.indiceDia, { estado: dia.estado || "A", extrasMin: Math.floor((Number(dia.extrasMin) || 0) / 60) * 60 + Math.max(0, Math.min(59, parseInt(e.target.value, 10) || 0)) })}
                        style={{ ...input, width: "80px", padding: "8px 10px" }}
                      />
                      <span style={{ fontSize: "13px", color: "#555" }}>min</span>
                    </div>
                  </div>

                  <label
                    style={{
                      fontWeight: "600",
                      fontSize: "13px",
                      color: "#777",
                      display: "block",
                      textAlign: "left"
                    }}
                  >
                    Observaciones
                  </label>
                  <textarea
                    placeholder="Horas extras, permisos, retardos, notas del día..."
                    value={dia.observaciones}
                    onChange={(e) =>
                      actualizarDia(detalle.colaborador.id, detalle.indiceDia, {
                        observaciones: e.target.value
                      })
                    }
                    style={{
                      ...input,
                      marginTop: "6px",
                      minHeight: "95px",
                      resize: "vertical",
                      textAlign: "left"
                    }}
                  />

                  <button
                    onClick={() => setDetalle(null)}
                    style={{
                      marginTop: "22px",
                      width: "100%",
                      background: VINO,
                      color: "#fff",
                      border: "none",
                      borderRadius: 0,
                      padding: "15px",
                      cursor: "pointer",
                      fontWeight: "700",
                      fontSize: "15px"
                    }}
                  >
                    Listo
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {enviarCorreo && (() => {
        const { mes, semana, nombreArchivo } = infoSemanaPDF();
        return (
          <EnviarCorreoModal
            titulo="Enviar asistencias por correo"
            archivo={nombreArchivo}
            generarPDF={asistenciaPDFBase64}
            extras={[{
              archivo: nombreArchivoHoja(semana, lunes),
              etiqueta: "hoja para firmar de los trabajadores",
              generar: () => hojaFirmasAsistenciaPDF({ trabajadores: trabajadoresHoja(semanales), lunes, semana, descargar: false }),
            }]}
            asuntoInicial={`Asistencias · Semana ${semana} · ${mes} ${lunes.getFullYear()}`}
            mensajeInicial={`Buen día,\n\nAdjunto la lista de asistencia de la semana ${semana} y la hoja para firmar de los trabajadores (del ${formatoCorto(fechasSemana[0])} al ${formatoCorto(fechasSemana[6])}).\n\nSaludos.`}
            claveCorreo="asistencias_correo"
            onClose={() => setEnviarCorreo(false)}
          />
        );
      })()}

    </Layout>
  );
}

export default Asistencias;
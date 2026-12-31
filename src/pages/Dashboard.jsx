import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import DeleteButton from "../components/DeleteButton";
import { useFondoInicio } from "../hooks/useFondoInicio";
import Contador from "../components/Contador";
import { useSharedTable } from "../hooks/useSharedTable";
import { useCotizaciones } from "../hooks/useCotizaciones";
import { usePerfiles } from "../hooks/usePerfiles";
import { useAuth } from "../contexts/AuthContext";
import { supabase } from "../supabaseClient";
import { migrarLocalStorage } from "../utils/migrarLocalStorage";
import { IconoCampana, IconoPortapapeles, IconoBarras, IconoPersonas, IconoTareas, IconoRayo, IconoNube, IconoChat, IconoCorreo } from "../components/Icons";
import { BarraWidget, AgregarWidget } from "../components/TableroEditor";
import { WIDGETS, MAX_NOTAS, tableroInicial, normalizarTablero } from "../utils/tablero";

const ACCESOS_DIRECTOS = [
  { nombre: "OneDrive", url: "https://onedrive.live.com/", Icono: IconoNube, color: "#0a6cf0" },
  { nombre: "WhatsApp Web", url: "https://web.whatsapp.com/", Icono: IconoChat, color: "#1f8b4c" },
  { nombre: "Outlook", url: "https://outlook.office.com/mail/", Icono: IconoCorreo, color: "#0a6cf0" },
  { nombre: "Terex Partsbook", url: "https://partsbook.terex.com/awp/catalog/app", Icono: IconoEngrane, color: "#e3a500" }
];

// engrane (catálogo de refacciones Terex)
function IconoEngrane(props) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
      <circle cx="12" cy="12" r="6.6" />
    </svg>
  );
}

const DIAS_ACTIVIDAD = 5;   // la Actividad Reciente muestra solo estos días

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIA_DESCANSO = 6;

function diasPara(f) {
  if (!f) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((new Date(f + "T00:00:00") - hoy) / 86400000);
}

function lunesDeLaSemana(fecha) {
  const d = new Date(fecha);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}

function numeroDeSemana(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const primerJueves = new Date(d.getFullYear(), 0, 4);
  primerJueves.setDate(primerJueves.getDate() + 3 - ((primerJueves.getDay() + 6) % 7));
  return 1 + Math.round((d - primerJueves) / (7 * 24 * 60 * 60 * 1000));
}

// "hace 5 min", "hace 2 h" o la fecha
function haceCuanto(iso, ahora) {
  const s = Math.max(0, Math.round((ahora - (Date.parse(iso || "") || 0)) / 1000));
  if (s < 60) return "ahora";
  if (s < 3600) return "hace " + Math.floor(s / 60) + " min";
  if (s < 86400) return "hace " + Math.floor(s / 3600) + " h";
  return new Date(iso).toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
}

function Dashboard() {
  const { isAdmin, user } = useAuth();
  const fondo = useFondoInicio(); // imagen de fondo y tarjetas de vidrio
  const navigate = useNavigate();
  const { registros: pendientes, loading, guardar, eliminar } = useSharedTable("pendientes");
  const { registros: equiposInternos } = useSharedTable("equipos_internos");
  const { registros: equiposExternos } = useSharedTable("equipos_externos");
  const { registros: alquileres } = useSharedTable("alquileres");
  const alquileresActivos = alquileres.filter((a) => !a.finalizado).length;
  const { registros: colaboradores } = useSharedTable("colaboradores");
  const { registros: cotizacionesRenta } = useCotizaciones("renta");
  const { registros: tareas } = useSharedTable("tareas");
  const { perfiles } = usePerfiles();
  const nombreAsignado = (t) => (t.asignadoId ? perfiles.find((p) => p.id === t.asignadoId)?.nombre : "") || t.asignadoNombre || "Sin asignar";

  const tareasAbiertas = tareas.filter((t) => t.estado !== "hecho");
  const misTareas = tareasAbiertas.filter((t) => t.asignadoId === user?.id);

  // actividad del sistema: "Damián modificó la bitácora", "Alex registró asistencias"… (en vivo)
  const [movimientos, setMovimientos] = useState([]);
  const [ahoraAct, setAhoraAct] = useState(() => Date.now());
  useEffect(() => {
    let vivo = true;
    // solo lo de los últimos 5 días (lo más viejo se borra solo en Supabase)
    const desde = new Date(Date.now() - DIAS_ACTIVIDAD * 86400000).toISOString();
    supabase.from("actividad").select("*").gte("creado", desde).order("creado", { ascending: false }).limit(8)
      .then(({ data }) => { if (vivo && data) setMovimientos(data); });
    const canal = supabase
      .channel("inicio-actividad-" + Math.random().toString(36).slice(2))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "actividad" }, (p) =>
        setMovimientos((lista) => (lista.some((a) => a.id === p.new.id) ? lista : [p.new, ...lista].slice(0, 8))))
      .subscribe();
    const reloj = setInterval(() => setAhoraAct(Date.now()), 30000);
    return () => { vivo = false; supabase.removeChannel(canal); clearInterval(reloj); };
  }, []);

  const equiposConMantto = [
    ...equiposInternos.map((e) => ({ ...e, origen: "Interno", href: "/internos" })),
    ...equiposExternos.filter((e) => e.estado !== "Devuelto").map((e) => ({ ...e, origen: "Externo", href: "/externos" }))
  ];

  const alertasMantto = equiposConMantto
    .map((e) => ({ ...e, dias: diasPara(e.proximoMantto) }))
    .filter((e) => e.dias !== null && e.dias <= 15)
    .sort((a, b) => a.dias - b.dias)
    .slice(0, 6);

  const manttosPendientes = equiposConMantto.filter((e) => {
    const d = diasPara(e.proximoMantto);
    return d !== null && d <= 15;
  }).length;

  // ---- Rentas por mes (últimos 6 meses) ----
  const hoy = new Date();
  const mesesGrafica = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - (5 - i), 1);
    return { clave: `${d.getFullYear()}-${d.getMonth()}`, etiqueta: MESES_CORTOS[d.getMonth()], cantidad: 0 };
  });
  cotizacionesRenta.forEach((c) => {
    if (!c.fecha) return;
    const partes = c.fecha.split("/");
    if (partes.length !== 3) return;
    const d = new Date(+partes[2], +partes[1] - 1, +partes[0]);
    if (isNaN(d)) return;
    const m = mesesGrafica.find((x) => x.clave === `${d.getFullYear()}-${d.getMonth()}`);
    if (m) m.cantidad += 1;
  });
  const maxRentasMes = Math.max(1, ...mesesGrafica.map((m) => m.cantidad));

  // ---- Asistencias de la semana actual ----
  const [asistSemana, setAsistSemana] = useState(null);
  const claveSemanaActual = `${lunesDeLaSemana(hoy).getFullYear()}-S${numeroDeSemana(hoy)}`;
  useEffect(() => {
    supabase
      .from("asistencias")
      .select("data")
      .eq("id", claveSemanaActual)
      .maybeSingle()
      .then(({ data }) => setAsistSemana(data?.data || {}));
  }, [claveSemanaActual]);

  const colaboradoresActivos = colaboradores.filter((c) => !c.baja);
  let presentes = 0, faltas = 0;
  colaboradoresActivos.forEach((c) => {
    for (let i = 0; i < 7; i++) {
      if (i === DIA_DESCANSO) continue;
      const dia = asistSemana?.[c.id]?.[i];
      if (dia?.estado === "A") presentes++;
      else if (dia?.estado === "F") faltas++;
    }
  });
  const diaHoy = (hoy.getDay() + 6) % 7;
  const resumenPersonas = colaboradoresActivos.map((c) => {
    const dias = [0, 1, 2, 3, 4, 5].map((i) => asistSemana?.[c.id]?.[i]?.estado || "");
    const asistencias = dias.filter((d) => d === "A").length;
    const faltasP = dias.filter((d) => d === "F").length;
    const registrados = asistencias + faltasP;
    return {
      id: c.id,
      nombre: c.nombre,
      puesto: c.puesto,
      dias,
      asistencias,
      faltas: faltasP,
      porcentaje: registrados ? Math.round((asistencias / registrados) * 100) : null
    };
  });
  const totalRegistrosSemana = presentes + faltas;
  const porcentajeAsistencia = totalRegistrosSemana ? Math.round((presentes / totalRegistrosSemana) * 100) : null;

  const [nuevoPendiente, setNuevoPendiente] = useState("");
  const [nuevoAsignado, setNuevoAsignado] = useState("");
  const [asisRapidoId, setAsisRapidoId] = useState("");
  const [guardandoAsis, setGuardandoAsis] = useState(false);
  const [migrando, setMigrando] = useState(false);

  // ---- Tablero personal: widgets, orden y color de cada usuario (se guarda en su cuenta) ----
  const [tablero, setTablero] = useState(() => normalizarTablero(user?.user_metadata?.tablero));
  const [notasTexto, setNotasTexto] = useState(tablero.notas);
  const [editando, setEditando] = useState(false);
  // "Editar tablero" se abre desde el menú de perfil (ajustes)
  useEffect(() => {
    const abrir = () => {
      setEditando(true);
      setTimeout(() => document.querySelector(".barra-tablero")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    };
    window.addEventListener("maqsol:editar-tablero", abrir);
    return () => window.removeEventListener("maqsol:editar-tablero", abrir);
  }, []);
  const tableroDe = useRef(user?.id || null);
  useEffect(() => {
    // si la sesión llega después de abrir la página, se toma el tablero guardado de ese usuario
    if (!user?.id || tableroDe.current === user.id) return;
    tableroDe.current = user.id;
    const t = normalizarTablero(user.user_metadata?.tablero);
    setTablero(t);
    setNotasTexto(t.notas);
  }, [user]);
  const guardadoPendiente = useRef(null);
  const porGuardar = useRef(null); // último tablero que falta mandar a la cuenta
  const mandarTablero = async (t) => {
    porGuardar.current = null;
    const { error } = await supabase.auth.updateUser({ data: { tablero: t } });
    if (error) alert("No se pudo guardar tu tablero: " + error.message);
  };
  const cambiarTablero = (nuevo) => {
    setTablero(nuevo);
    porGuardar.current = nuevo;
    clearTimeout(guardadoPendiente.current);
    guardadoPendiente.current = setTimeout(() => mandarTablero(nuevo), 700);
  };
  // si sales del Panel justo después de un cambio, se guarda de una vez
  useEffect(() => () => {
    clearTimeout(guardadoPendiente.current);
    if (porGuardar.current) supabase.auth.updateUser({ data: { tablero: porGuardar.current } });
  }, []);
  const widgetsVisibles = tablero.widgets;
  const faltantes = Object.keys(WIDGETS).filter((tipo) => !tablero.widgets.some((w) => w.tipo === tipo));
  const moverWidget = (i, d) => {
    const lista = [...tablero.widgets];
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    cambiarTablero({ ...tablero, widgets: lista });
  };
  const colorWidget = (tipo, color) => cambiarTablero({ ...tablero, widgets: tablero.widgets.map((w) => (w.tipo === tipo ? { ...w, color } : w)) });
  const quitarWidget = (tipo) => cambiarTablero({ ...tablero, widgets: tablero.widgets.filter((w) => w.tipo !== tipo) });
  const agregarWidget = (tipo) => cambiarTablero({ ...tablero, widgets: [...tablero.widgets, { tipo, color: "" }] });
  const restablecerTablero = () => {
    if (!window.confirm("¿Regresar tu tablero a como venía (widgets, orden y colores)? Tus notas se quedan.")) return;
    cambiarTablero({ ...tableroInicial(), notas: tablero.notas });
  };
  const [resultadoMigracion, setResultadoMigracion] = useState(null);

  const correrMigracion = async () => {
    if (
      !window.confirm(
        "Esto sube a la base de datos compartida todo lo que este navegador tenga guardado localmente (equipos, fletes, checklists, clientes, cotizaciones, etc.). Solo debe correrse una vez. ¿Continuar?"
      )
    )
      return;
    setMigrando(true);
    const resumen = await migrarLocalStorage(user?.email, user?.id);
    setResultadoMigracion(resumen);
    setMigrando(false);
  };

  const agregarPendiente = () => {
    if (!nuevoPendiente.trim()) return;

    guardar(String(Date.now()), {
      texto: nuevoPendiente,
      asignado: nuevoAsignado.trim(),
      completado: false
    });

    setNuevoPendiente("");
    setNuevoAsignado("");
  };

  // Etiqueta de estado: En proceso (azul) o Sin iniciar (gris)
  const chipEstado = (enProceso, onClick) => {
    const estilo = {
      marginLeft: "8px", fontSize: "11px", fontWeight: "700", padding: "2px 8px", borderRadius: "10px", border: "none",
      color: enProceso ? "#1565c0" : "#777", background: enProceso ? "#e8f1fb" : "#eee",
      cursor: onClick ? "pointer" : "default"
    };
    const texto = enProceso ? "En proceso" : "Sin iniciar";
    return onClick
      ? <button type="button" style={estilo} onClick={onClick} title="Clic para cambiar el estado">{texto}</button>
      : <span style={estilo}>{texto}</span>;
  };

  const cambiarEstadoPendiente = (item) => {
    guardar(item.id, { ...item, enProceso: !item.enProceso });
  };

  const guardarAsisRapido = async (estado) => {
    if (!asisRapidoId) return;
    setGuardandoAsis(true);
    const nuevaData = {
      ...asistSemana,
      [asisRapidoId]: { ...(asistSemana?.[asisRapidoId] || {}), [diaHoy]: { estado } }
    };
    await supabase.from("asistencias").upsert({ id: claveSemanaActual, data: nuevaData });
    setAsistSemana(nuevaData);
    setAsisRapidoId("");
    setGuardandoAsis(false);
  };

  const togglePendiente = (item) => {
    guardar(item.id, { ...item, completado: !item.completado });
  };

  const eliminarPendiente = (item) => {
    eliminar(item.id);
  };

  // Movimiento del panel: las tarjetas entran solas (CSS); los paneles aparecen
  // conforme se ven en pantalla. useLayoutEffect para ocultarlos ANTES del primer
  // pintado (si no, se verían un instante y luego desaparecerían).
  const refDash = useRef(null);
  const claveWidgets = tablero.widgets.map((w) => w.tipo).join(",");
  useLayoutEffect(() => {
    const dash = refDash.current;
    if (!dash || !("IntersectionObserver" in window)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    dash.classList.add("anim-lista");
    const io = new IntersectionObserver((entradas) => {
      entradas.filter((e) => e.isIntersecting).forEach((e, i) => {
        e.target.style.transitionDelay = `${i * 90}ms`;   // los que entran juntos, escalonados
        e.target.classList.add("visto");
        io.unobserve(e.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    dash.querySelectorAll(".panel:not(.visto)").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [claveWidgets, editando]);

  // Contenido de cada widget del tablero (cada usuario elige cuáles ve, el orden y el color)
  const contenidoWidget = {
    alertas: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoCampana style={{ color: "var(--acento-sistema, var(--acento))" }} /> Alertas y Noticias
        </h3>

        {alertasMantto.length === 0 ? (
          <p>No hay mantenimientos próximos ni vencidos en los siguientes 15 días.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {alertasMantto.map((e) => {
              const vencido = e.dias < 0;
              const color = vencido ? "#c62828" : e.dias <= 3 ? "#c98a00" : "#1f8b4c";
              return (
                <Link
                  key={e.origen + e.id}
                  to={e.href}
                  onClick={ev => ev.stopPropagation()}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    textDecoration: "none",
                    color: "inherit",
                    padding: "8px 0",
                    borderBottom: "1px solid #ececec"
                  }}
                >
                  <span>
                    <strong>{e.tipo || "Equipo"}</strong>{" "}
                    <span style={{ color: "#999", fontSize: "12px" }}>
                      {e.marca} {e.modelo} · {e.origen}
                    </span>
                  </span>
                  <span style={{ color, fontWeight: 700, fontSize: "13px", whiteSpace: "nowrap" }}>
                    {vencido ? `Vencido ${Math.abs(e.dias)} d` : `Faltan ${e.dias} d`}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </>
    ),
    pendientes: (
      <>

        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoPortapapeles style={{ color: "var(--acento-sistema, var(--acento))" }} /> Pendientes
        </h3>

        <div className="agregar-pendiente" onClick={e => e.stopPropagation()}>

          <input
            type="text"
            placeholder="Nuevo pendiente..."
            value={nuevoPendiente}
            onChange={(e) =>
              setNuevoPendiente(e.target.value)
            }
          />

          <input
            type="text"
            placeholder="¿Para quién es?"
            value={nuevoAsignado}
            onChange={(e) =>
              setNuevoAsignado(e.target.value)
            }
            style={{ maxWidth: "160px" }}
          />

          <button
            className="btn-agregar"
            onClick={agregarPendiente}
          >
            Agregar
          </button>

        </div>

        <div className="lista-pendientes" onClick={e => e.stopPropagation()}>

          {loading && <p style={{ color: "#999" }}>Cargando…</p>}

          {!loading && tareasAbiertas.map((t) => (
            <div key={"tarea-" + t.id} className="pendiente-item">
              <span>
                {t.titulo}
                <span style={{ marginLeft: "8px", fontSize: "11px", fontWeight: "700", color: "var(--acento)", background: "#f7e6e9", padding: "2px 8px", borderRadius: "10px" }}>
                  {nombreAsignado(t)}
                </span>
                {chipEstado(t.estado === "progreso")}
                <span style={{ marginLeft: "6px", fontSize: "11px", color: "#999" }}>Tarea{t.fechaLimite ? " · vence " + new Date(t.fechaLimite + "T00:00:00").toLocaleDateString("es-MX") : ""}</span>
              </span>
              <div className="acciones-pendiente">
                <Link to="/tareas" className="btn-check" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }} title="Abrir en Tareas">→</Link>
              </div>
            </div>
          ))}

          {!loading && pendientes.map((item) => (

            <div
              key={item.id}
              className="pendiente-item"
            >

              <span
                style={{
                  textDecoration:
                    item.completado
                      ? "line-through"
                      : "none",
                }}
              >
                {item.texto}
                {item.asignado && (
                  <span
                    style={{
                      marginLeft: "8px",
                      fontSize: "11px",
                      fontWeight: "700",
                      color: "var(--acento)",
                      background: "#f7e6e9",
                      padding: "2px 8px",
                      borderRadius: "10px",
                    }}
                  >
                    {item.asignado}
                  </span>
                )}
                {!item.completado && chipEstado(!!item.enProceso, () => cambiarEstadoPendiente(item))}
              </span>

              <div className="acciones-pendiente">

                <label className="chk-sys chk-verde chk-pendiente" title={item.completado ? "Marcar como no hecho" : "Marcar como hecho"}>
                  <input
                    type="checkbox"
                    checked={!!item.completado}
                    onChange={() => togglePendiente(item)}
                  />
                  <span className="checkmark" />
                </label>

                {(
                  <DeleteButton
                    size="md"
                    title="Eliminar pendiente"
                    onConfirm={() => eliminarPendiente(item)}
                  />
                )}

              </div>

            </div>

          ))}

        </div>

      </>
    ),
    rentas: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoBarras style={{ color: "var(--acento-sistema, var(--acento))" }} /> Rentas por Mes
        </h3>

        {(() => {
          // escala "redonda" (1, 2, 5, 10…) con 4 líneas guía; la gráfica siempre ocupa su caja aunque todo esté en 0
          const paso = [1, 2, 5, 10, 20, 50, 100].find((x) => x * 4 >= maxRentasMes) || Math.ceil(maxRentasMes / 4);
          const tope = paso * 4;
          const total = mesesGrafica.reduce((t, m) => t + m.cantidad, 0);
          const ALTO = 170;
          return (
            <>
              <div style={{ display: "flex", gap: "8px", alignItems: "baseline", margin: "0 0 14px" }}>
                <strong className="rentas-total" style={{ fontSize: "28px" }}>{total}</strong>
                <span style={{ color: "#777", fontSize: "14px" }}>cotizaciones de renta en los últimos 6 meses</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "28px 1fr", gap: "8px" }}>
                <div style={{ position: "relative", height: ALTO }}>
                  {[0, 1, 2, 3, 4].map((k) => (
                    <span key={k} style={{ position: "absolute", right: 0, bottom: (k / 4) * ALTO - 7, fontSize: "11px", color: "#aaa" }}>{paso * k}</span>
                  ))}
                </div>
                <div style={{ position: "relative", height: ALTO, borderBottom: "2px solid #d9dee5" }}>
                  {[1, 2, 3, 4].map((k) => (
                    <div key={k} style={{ position: "absolute", left: 0, right: 0, bottom: (k / 4) * ALTO, borderTop: "1px dashed #edf0f3" }} />
                  ))}
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", gap: "14px", padding: "0 6px" }}>
                    {mesesGrafica.map((m, i) => (
                      <div key={m.clave} style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
                        <span style={{ fontSize: "12px", fontWeight: 700, color: m.cantidad ? "var(--acento)" : "#c3c9d1", marginBottom: "4px" }}>{m.cantidad}</span>
                        <div
                          className="barra-crece"
                          title={`${m.etiqueta}: ${m.cantidad}`}
                          style={{
                            animationDelay: `${i * 70}ms`,
                            width: "100%",
                            maxWidth: "40px",
                            height: m.cantidad ? `${(m.cantidad / tope) * 100}%` : "3px",
                            background: m.cantidad ? "linear-gradient(180deg, var(--acento), var(--acento-oscuro, var(--acento)))" : "#e3e7ec",
                            borderRadius: "6px 6px 0 0"
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
                <div />
                <div style={{ display: "flex", gap: "14px", padding: "0 6px" }}>
                  {mesesGrafica.map((m) => (
                    <span key={m.clave} style={{ flex: 1, textAlign: "center", fontSize: "12px", color: "#888", textTransform: "capitalize" }}>{m.etiqueta}</span>
                  ))}
                </div>
              </div>
              {total === 0 && <p style={{ fontSize: "13px", color: "#999", margin: "12px 0 0" }}>Aún no hay cotizaciones de renta en estos meses.</p>}
            </>
          );
        })()}
      </>
    ),
    asistencias: (
      <>

        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoPersonas style={{ color: "var(--acento-sistema, var(--acento))" }} /> Asistencias de la Semana
        </h3>

        {colaboradoresActivos.length > 0 && (
          <div style={{ display:"flex", gap:8, marginBottom:12 }} onClick={e => e.stopPropagation()}>
            <select
              value={asisRapidoId}
              onChange={e => setAsisRapidoId(e.target.value)}
              style={{ flex:1, padding:"8px 10px", border:"2px solid #222", fontSize:13 }}
            >
              <option value="">Registrar asistencia hoy…</option>
              {colaboradoresActivos.map(c => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
            <button type="button" disabled={!asisRapidoId || guardandoAsis} onClick={() => guardarAsisRapido("A")}
              style={{ padding:"8px 14px", background:"#1f8b4c", color:"#fff", border:"none", fontWeight:700, cursor:"pointer", fontSize:13, opacity:!asisRapidoId?0.5:1 }}>✓</button>
            <button type="button" disabled={!asisRapidoId || guardandoAsis} onClick={() => guardarAsisRapido("F")}
              style={{ padding:"8px 14px", background:"#c62828", color:"#fff", border:"none", fontWeight:700, cursor:"pointer", fontSize:13, opacity:!asisRapidoId?0.5:1 }}>✗</button>
          </div>
        )}

        {colaboradoresActivos.length === 0 ? (
          <p>Aún no hay colaboradores registrados.</p>
        ) : (
          <>
            <p style={{ marginBottom: "12px" }}>
              {porcentajeAsistencia === null ? (
                "Todavía no se captura asistencia esta semana."
              ) : (
                <>
                  <strong style={{ fontSize: "28px", color: "var(--acento)" }}><Contador valor={porcentajeAsistencia} />%</strong>{" "}
                  de asistencia general ({presentes} asistencias, {faltas} faltas)
                </>
              )}
            </p>

            <div style={{ maxHeight: "300px", overflowY: "auto", paddingRight: "4px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "0 0 6px" }}>
                <span style={{ flex: 1 }} />
                <div style={{ display: "flex", gap: "4px" }}>
                  {["L", "M", "M", "J", "V", "S"].map((d, i) => (
                    <span
                      key={i}
                      style={{
                        width: "22px",
                        textAlign: "center",
                        fontSize: "11px",
                        fontWeight: i === diaHoy ? 800 : 500,
                        color: i === diaHoy ? "var(--acento)" : "#999"
                      }}
                    >
                      {d}
                    </span>
                  ))}
                </div>
                <span style={{ width: "92px" }} />
              </div>

              {resumenPersonas.map((p) => (
                <div
                  key={p.id}
                  style={{ display: "flex", alignItems: "center", gap: "10px", padding: "7px 0", borderTop: "1px solid #f0f0f0" }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "13.5px", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {p.nombre}
                    </div>
                    {p.puesto && <div style={{ fontSize: "11px", color: "#999" }}>{p.puesto}</div>}
                  </div>

                  <div style={{ display: "flex", gap: "4px" }}>
                    {p.dias.map((estado, i) => (
                      <span
                        key={i}
                        className={"dia-cuadro" + (estado === "A" ? " a" : estado === "F" ? " f" : "") + (i === diaHoy ? " hoy" : "")}
                        title={estado === "A" ? "Asistió" : estado === "F" ? "Faltó" : "Sin captura"}
                        style={{
                          width: "22px",
                          height: "22px",
                          borderRadius: "5px",
                          background: estado === "A" ? "#1f8b4c" : estado === "F" ? "#c62828" : "#e9e9e9",
                          outline: i === diaHoy ? "2px solid var(--acento)" : "none",
                          outlineOffset: "1px"
                        }}
                      >{estado === "A" ? "✓" : estado === "F" ? "✕" : ""}</span>
                    ))}
                  </div>

                  <div style={{ width: "92px" }}>
                    <div style={{ height: "7px", borderRadius: "4px", background: "#eee", overflow: "hidden" }}>
                      <div className="barra-llena" style={{ width: `${p.porcentaje ?? 0}%`, height: "100%", background: "var(--acento)" }} />
                    </div>
                    <div style={{ fontSize: "11px", color: "#777", marginTop: "3px" }}>
                      {p.porcentaje === null ? "sin datos" : `${p.asistencias}/${p.asistencias + p.faltas} · ${p.porcentaje}%`}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "14px", fontSize: "11px", color: "#888", margin: "10px 0 4px" }}>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "#1f8b4c", marginRight: 5 }} />Asistió</span>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "#c62828", marginRight: 5 }} />Faltó</span>
              <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "#e9e9e9", marginRight: 5 }} />Sin captura</span>
            </div>
          </>
        )}

        <Link
          to="/asistencias"
          className="btn-panel"
          onClick={e => e.stopPropagation()}
        >
          Ir a Asistencias
        </Link>

      </>
    ),
    accesos: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoRayo style={{ color: "var(--acento-sistema, var(--acento))" }} /> Accesos Directos
        </h3>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "4px" }}>
          {ACCESOS_DIRECTOS.map((a) => (
            <a
              key={a.nombre}
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 8px",
                borderRadius: "10px",
                textDecoration: "none",
                color: "#333"
              }}
              onMouseOver={(e) => (e.currentTarget.style.background = "#f7f7f7")}
              onMouseOut={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <span
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "9px",
                  background: a.color + "1a",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }}
              >
                <a.Icono style={{ color: a.color, width: "19px", height: "19px" }} />
              </span>
              <span style={{ fontWeight: 600, fontSize: "14px" }}>{a.nombre}</span>
              <span style={{ marginLeft: "auto", color: "#bbb", fontSize: "13px" }}>↗</span>
            </a>
          ))}
        </div>
      </>
    ),
    actividad: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoTareas style={{ color: "var(--acento-sistema, var(--acento))" }} /> Actividad Reciente
        </h3>

        {movimientos.filter((a) => ahoraAct - new Date(a.creado).getTime() < DIAS_ACTIVIDAD * 86400000).length === 0 ? (
          <p>Todavía no hay movimientos registrados.</p>
        ) : (
          <div className="actividad-lista">
            {movimientos.filter((a) => ahoraAct - new Date(a.creado).getTime() < DIAS_ACTIVIDAD * 86400000).map((a) => {
              const nombre = a.autor_nombre || "Alguien";
              const resto = (a.descripcion || "").startsWith(nombre) ? a.descripcion.slice(nombre.length) : " " + (a.descripcion || "");
              return (
                <div key={a.id} className="actividad-fila">
                  <span className="actividad-inicial" aria-hidden="true">{nombre.trim().charAt(0).toUpperCase()}</span>
                  <div className="actividad-texto">
                    <div><strong>{nombre}</strong>{resto}</div>
                    <small>{haceCuanto(a.creado, ahoraAct)}</small>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>
    ),
    misTareas: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoTareas style={{ color: "var(--acento-sistema, var(--acento))" }} /> Mis tareas
        </h3>
        {misTareas.length === 0 ? (
          <p>No tienes tareas abiertas asignadas.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {misTareas.slice(0, 8).map((t) => (
              <Link key={t.id} to="/tareas" onClick={(ev) => ev.stopPropagation()} className="pendiente-item" style={{ textDecoration: "none", color: "inherit" }}>
                <span>
                  {t.titulo}
                  {chipEstado(t.estado === "progreso")}
                  {t.fechaLimite && <span style={{ marginLeft: "6px", fontSize: "11px", color: diasPara(t.fechaLimite) < 0 ? "#c62828" : "#999" }}>vence {new Date(t.fechaLimite + "T00:00:00").toLocaleDateString("es-MX")}</span>}
                </span>
                <span style={{ color: "#bbb" }}>→</span>
              </Link>
            ))}
            {misTareas.length > 8 && <p style={{ fontSize: "12.5px", margin: 0 }}>y {misTareas.length - 8} más…</p>}
          </div>
        )}
        <Link to="/tareas" className="btn-panel" onClick={(e) => e.stopPropagation()}>Ir a Tareas</Link>
      </>
    ),
    notas: (
      <>
        <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <IconoPortapapeles style={{ color: "var(--acento-sistema, var(--acento))" }} /> Mis notas
        </h3>
        <textarea
          value={notasTexto}
          onChange={(e) => { const v = e.target.value.slice(0, MAX_NOTAS); setNotasTexto(v); cambiarTablero({ ...tablero, notas: v }); }}
          onClick={(e) => e.stopPropagation()}
          placeholder="Escribe aquí lo que quieras recordar. Solo tú ves estas notas."
          style={{ width: "100%", minHeight: "170px", boxSizing: "border-box", padding: "12px 14px", border: "2px solid #222", borderRadius: 0, fontSize: "14px", fontFamily: "inherit", lineHeight: 1.6, resize: "vertical" }}
        />
        <div style={{ fontSize: "11px", color: "#999", marginTop: "6px", display: "flex", justifyContent: "space-between" }}>
          <span>Se guardan solas mientras escribes.</span>
          <span>{notasTexto.length}/{MAX_NOTAS}</span>
        </div>
      </>
    )
  };


  return (
    <div className="app">

      <Sidebar />

      <main className={"contenido dash" + (fondo.activo ? " con-fondo" : "")} ref={refDash} style={{ "--acento-sistema": "var(--acento)", ...fondo.vars }}>

        <header
          className="header"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "20px" }}
        >
          <div className="dash-titulo">
            <h1>Inicio</h1>
          </div>
          <div className="header-derecha">
            <div className="acciones-rapidas">
              {/* accesos directos (se abren en otra pestaña) */}
              {ACCESOS_DIRECTOS.map((a) => (
                <a key={a.nombre} className="accion-rapida acceso-directo" href={a.url} target="_blank" rel="noopener noreferrer" title={a.nombre} aria-label={a.nombre} style={{ "--ad-color": a.color }}>
                  <a.Icono style={{ width: "20px", height: "20px" }} />
                  <span className="acceso-nombre">{a.nombre}</span>
                </a>
              ))}
              <span className="accesos-separador" aria-hidden="true" />
              {/* acceso directo: abre Recepción con el formulario de checklist nuevo */}
              <button
                type="button"
                className="accion-rapida principal"
                onClick={() => navigate("/recepcion?nuevo=1")}
                title="Abrir un checklist nuevo de entrega o salida de equipo"
                aria-label="Nuevo checklist"
              >
                <span className="accion-icono"><IconoPortapapeles aria-hidden="true" /></span>
                <span className="accion-texto">Nuevo checklist</span>
              </button>
            </div>
          </div>

          {/* barra de arriba en una sola línea: accesos rápidos y el saludo (en tablet/celular, junto al botón ☰) */}
        </header>

        {isAdmin && (
          <div
            className="aviso-migrar"
          >
            <span className="aviso-migrar-icono" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5" />
                <path d="M12 12v8" /><path d="M8.5 15.5 12 12l3.5 3.5" />
              </svg>
            </span>
            <div className="aviso-migrar-texto">
              <strong>Migrar datos de este navegador</strong>
              <p>Solo se hace una vez: sube lo que ya capturaste aquí a la base de datos compartida, para que todos lo vean.</p>
            </div>
            <button type="button" className="aviso-migrar-boton" onClick={correrMigracion} disabled={migrando}>
              {migrando ? "Migrando…" : "Migrar ahora"}
            </button>
            {resultadoMigracion && (
              <div style={{ width: "100%", fontSize: "12.5px", color: "#555" }}>
                {resultadoMigracion.map((linea, i) => (
                  <div key={i}>{linea}</div>
                ))}
                {resultadoMigracion.length === 0 && <div>No había nada nuevo que migrar.</div>}
              </div>
            )}
          </div>
        )}

        <section className="cards-grid">

          <Link to="/internos" className="card">
            <h3>EQUIPOS INTERNOS</h3>
            <div className="numero"><Contador valor={equiposInternos.length} /></div>
            <p>Unidades registradas</p>
          </Link>

          <Link to="/alquileres" className="card">
            <h3>ALQUILERES ACTIVOS</h3>
            <div className="numero"><Contador valor={alquileresActivos} /></div>
            <p>Equipos en renta ahora</p>
          </Link>

          <Link to="/internos" className="card">
            <h3>MANTTOS PENDIENTES</h3>
            <div className="numero"><Contador valor={manttosPendientes} /></div>
            <p>Próximos o vencidos</p>
          </Link>

          <Link to="/tareas" className="card">
            <h3>TAREAS ABIERTAS</h3>
            <div className="numero"><Contador valor={tareasAbiertas.length} /></div>
            <p>{misTareas.length} asignadas a ti</p>
          </Link>

        </section>

        {/* solo mientras se edita el tablero (se abre desde el menú de perfil → Editar tablero) */}
        {editando && <div className="barra-tablero" style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "10px", flexWrap: "wrap", margin: "0 0 14px" }}>
          {editando && <span className="barra-tablero-aviso" style={{ fontSize: "13px", color: "#666", marginRight: "auto" }}>Mueve, cambia el color o quita tus widgets. Solo cambia <b>tu</b> tablero.</span>}
          {editando && (
            <button type="button" className="btn-sys" onClick={restablecerTablero} style={{ background: "#fff", color: "#111", border: "2px solid #111", borderRadius: 0, padding: "9px 16px", fontWeight: 800, fontSize: "13px", cursor: "pointer", fontFamily: "'Montserrat',sans-serif" }}>
              Restablecer
            </button>
          )}
          <button type="button" className="btn-sys" onClick={() => setEditando((v) => !v)}
            style={{ background: editando ? "#2e7d32" : "#111", color: "#fff", border: "2px solid #111", borderRadius: 0, padding: "9px 18px", fontWeight: 800, fontSize: "13px", cursor: "pointer", fontFamily: "'Montserrat',sans-serif" }}>
            {editando ? "✓ Listo" : "✎ Editar tablero"}
          </button>
        </div>}

        <section className="paneles">
          {widgetsVisibles.map((w, i) => {
            const ruta = WIDGETS[w.tipo].ruta;
            return (
              <div
                key={w.tipo}
                className={"panel" + (editando ? " panel-editando" : "")}
                style={w.color ? { "--acento": w.color, borderLeftColor: w.color } : undefined}
                onClick={() => !editando && ruta && navigate(ruta)}
              >
                {editando && (
                  <BarraWidget
                    widget={w}
                    primero={i === 0}
                    ultimo={i === widgetsVisibles.length - 1}
                    onMover={(d) => moverWidget(i, d)}
                    onColor={(c) => colorWidget(w.tipo, c)}
                    onQuitar={() => quitarWidget(w.tipo)}
                  />
                )}
                <div style={editando ? { pointerEvents: "none" } : undefined}>
                  {contenidoWidget[w.tipo]}
                </div>
              </div>
            );
          })}
          {widgetsVisibles.length === 0 && !editando && (
            <div className="panel" style={{ cursor: "default" }}>
              <h3 className="no-counter">Tablero vacío</h3>
              <p>Quitaste todos los widgets. Da clic en <b>✎ Editar tablero</b> para agregar los que quieras.</p>
            </div>
          )}
          {editando && <AgregarWidget faltantes={faltantes} onAgregar={agregarWidget} />}
        </section>

      </main>

    </div>
  );
}

export default Dashboard;
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import logoIndeco from "../assets/indeco-logo.png";
import UserMenu from "./UserMenu";
import DescargarApp from "./DescargarApp";
import RailNav from "./RailNav";
import IconoMenu from "./IconosMenu";
import { createPortal } from "react-dom";
import { CapaFondo } from "./FondoInicio";
import { useFondoInicio } from "../hooks/useFondoInicio";

function Sidebar() {
  const [abierto, setAbierto] = useState(false);

  const cerrar = () => setAbierto(false);

  const navigate = useNavigate();
  const cerrarSesion = async () => {
    await supabase.auth.signOut();
    navigate("/login");
  };

  // con mouse: si el menú está abierto y el cursor sale de él, se cierra solo (con una pausa corta
  // para que no se cierre por un roce; si el cursor regresa antes, se queda abierto)
  const salida = useRef(null);
  const alSalir = (e) => {
    if (!abierto || e.pointerType !== "mouse") return;
    clearTimeout(salida.current);
    salida.current = setTimeout(cerrar, 350);
  };
  const alEntrar = () => clearTimeout(salida.current);
  // en monitor (tema Minimalista) el menú se esconde: se abre al llevar el cursor a la orilla izquierda
  const entrada = useRef(null);
  const alBorde = (e) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(salida.current);
    entrada.current = setTimeout(() => setAbierto(true), 140);
  };
  const fueraDelBorde = () => clearTimeout(entrada.current);
  useEffect(() => () => clearTimeout(entrada.current), []);
  useEffect(() => () => clearTimeout(salida.current), []);

  // fondo con imagen y tarjetas de vidrio en todas las pantallas (se elige en Configuración → Fondo)
  const fondo = useFondoInicio();
  const { activo, vars } = fondo;
  const alfa = vars["--vidrio-alfa"];
  const blur = vars["--vidrio-blur"];
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle("con-fondo", activo);
    html.style.setProperty("--vidrio-alfa", alfa);
    html.style.setProperty("--vidrio-blur", blur);
    // vidrio al mínimo: modo cristal oscuro y transparente con letras blancas
    html.classList.toggle("vidrio-transparente", activo && Number(alfa) <= 0.45);
    return () => html.classList.remove("con-fondo", "vidrio-transparente"); // p. ej. al salir al login
  }, [activo, alfa, blur]);

  return (
    <>
      {createPortal(<CapaFondo fondo={fondo} />, document.body)}
      <button
        className={abierto ? "btn-menu abierto" : "btn-menu"}
        aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
        onClick={() => setAbierto(!abierto)}
        onPointerEnter={alEntrar}
        onPointerLeave={alSalir}
        title="Menú"
      >
        {abierto ? "✕" : "☰"}
      </button>

      <div
        className={abierto ? "fondo-menu visible" : "fondo-menu"}
        onClick={cerrar}
      ></div>

      <div className="borde-menu" aria-hidden="true" onPointerEnter={alBorde} onPointerLeave={fueraDelBorde} />
      <aside className={abierto ? "sidebar abierta" : "sidebar"} onPointerLeave={alSalir} onPointerEnter={alEntrar}>

        {/* cabecera: el perfil (antes estaba arriba en Inicio) */}
        <div className="sidebar-cabeza">
          <UserMenu enMenu />
        </div>

        {/* pestaña para regresar a Inicio */}
        <div className="menu-section menu-inicio">
          <RailNav onNavigate={cerrar} items={[{ label: "Inicio", href: "/", icono: <IconoMenu nombre="inicio" /> }]} />
        </div>

        <div className="menu-section">
          <h4>Clientes</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Cotización Venta", href: "/ventas", icono: <IconoMenu nombre="venta" /> },
              { label: "Cotización Renta", href: "/rentas", icono: <IconoMenu nombre="renta" /> },
              { label: "Cotización Refacciones", href: "/refacciones", icono: <IconoMenu nombre="refacciones" /> }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Equipos</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Equipos Internos", href: "/internos", icono: <IconoMenu nombre="internos" /> },
              { label: "Equipos Externos", href: "/externos", icono: <IconoMenu nombre="externos" /> },
              { label: "Rentas Activas", href: "/alquileres", icono: <IconoMenu nombre="rentasActivas" /> },
              { label: "Recepción Equipos", href: "/recepcion", icono: <IconoMenu nombre="recepcion" /> }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Operaciones</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Tareas", href: "/tareas", icono: <IconoMenu nombre="tareas" /> },
              { label: "Bitácora Fleteros", href: "/bitacora", icono: <IconoMenu nombre="bitacora" /> },
              { label: "Cargas de Combustible", href: "/diesel", icono: <IconoMenu nombre="combustible" /> },
              { label: "Generador de Contratos", href: "/contratos", icono: <IconoMenu nombre="contratos" /> }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Administración</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Asistencias", href: "/asistencias", icono: <IconoMenu nombre="asistencias" /> },
              { label: "Gestión de Clientes", href: "/clientes", icono: <IconoMenu nombre="clientes" /> },
              { label: "Archivos y Documentos", href: "/archivos", icono: <IconoMenu nombre="archivos" /> },
              { label: "Lista de Precios", href: "/precios", icono: <IconoMenu nombre="precios" /> },
              { label: "Órdenes de Compra", href: "/ordenes", icono: <IconoMenu nombre="ordenes" /> }
            ]}
          />
        </div>

        {/* hasta abajo: portal INDECO e instalar la app */}
        <div className="sidebar-pie">
          <Link to="/indeco" onClick={cerrar} className="sb-rapida sb-indeco" title="Portal INDECO · Inventarios" aria-label="Portal INDECO">
            <img src={logoIndeco} alt="INDECO" />
          </Link>
          <DescargarApp enMenu />
          <button type="button" className="sb-salir" onClick={cerrarSesion}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg>
            Cerrar sesión
          </button>
        </div>

      </aside>
    </>
  );
}

export default Sidebar;

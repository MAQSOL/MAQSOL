import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/logo.png";
import RailNav from "./RailNav";
import IconoMenu from "./IconosMenu";

function Sidebar() {
  const [abierto, setAbierto] = useState(false);

  const cerrar = () => setAbierto(false);

  // con mouse: si el menú está abierto y el cursor sale de él, se cierra solo (con una pausa corta
  // para que no se cierre por un roce; si el cursor regresa antes, se queda abierto)
  const salida = useRef(null);
  const alSalir = (e) => {
    if (!abierto || e.pointerType !== "mouse") return;
    clearTimeout(salida.current);
    salida.current = setTimeout(cerrar, 350);
  };
  const alEntrar = () => clearTimeout(salida.current);
  useEffect(() => () => clearTimeout(salida.current), []);

  return (
    <>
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

      <aside className={abierto ? "sidebar abierta" : "sidebar"} onPointerLeave={alSalir} onPointerEnter={alEntrar}>

        <Link
          to="/"
          onClick={cerrar}
          className="logo-container"
          style={{ display: "block", textDecoration: "none", color: "inherit", cursor: "pointer" }}
        >
          <img
            src={logo}
            alt="MAQSISTEM"
            className="logo-img"
          />

          <h2>MAQSISTEM</h2>
        </Link>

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

      </aside>
    </>
  );
}

export default Sidebar;

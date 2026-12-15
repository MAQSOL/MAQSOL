import { useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/logo.png";
import logoIndeco from "../assets/indeco-logo.png";
import RailNav from "./RailNav";
import { useAuth } from "../contexts/AuthContext";

function Sidebar() {
  const [abierto, setAbierto] = useState(false);
  const { isAdmin } = useAuth();

  const cerrar = () => setAbierto(false);

  return (
    <>
      <button
        className="btn-menu"
        onClick={() => setAbierto(!abierto)}
        title="Menú"
      >
        {abierto ? "✕" : "☰"}
      </button>

      <div
        className={abierto ? "fondo-menu visible" : "fondo-menu"}
        onClick={cerrar}
      ></div>

      <aside className={abierto ? "sidebar abierta" : "sidebar"}>

        <Link
          to="/"
          onClick={cerrar}
          className="logo-container"
          style={{ display: "block", textDecoration: "none", color: "inherit", cursor: "pointer" }}
          title="Ir al Dashboard"
        >
          <img
            src={logo}
            alt="MAQSISTEM"
            className="logo-img"
          />

          <h2>MAQSISTEM</h2>
        </Link>

        <Link to="/indeco" onClick={cerrar} className="btn-indeco" title="Portal INDECO · Inventarios">
          <img src={logoIndeco} alt="INDECO" />
          <span>Inventarios →</span>
        </Link>

        <div className="menu-section">
          <h4>Clientes</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Cotización Venta", href: "/ventas" },
              { label: "Cotización Renta", href: "/rentas" },
              { label: "Cotización Refacciones", href: "/refacciones" }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Equipos</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Equipos Internos", href: "/internos" },
              { label: "Equipos Externos", href: "/externos" },
              { label: "Rentas Activas", href: "/alquileres" },
              { label: "Recepción Equipos", href: "/recepcion" }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Operaciones</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Tareas", href: "/tareas" },
              { label: "Bitácora Fleteros", href: "/bitacora" },
              { label: "Cargas de Combustible", href: "/diesel" },
              { label: "Generador de Contratos", href: "/contratos" }
            ]}
          />
        </div>

        <div className="menu-section">
          <h4>Administración</h4>
          <RailNav
            onNavigate={cerrar}
            items={[
              { label: "Asistencias", href: "/asistencias" },
              { label: "Gestión de Clientes", href: "/clientes" },
              { label: "Archivos y Documentos", href: "/archivos" },
              { label: "Lista de Precios", href: "/precios" },
              { label: "Órdenes de Compra", href: "/ordenes" },
              ...(isAdmin ? [{ label: "Documentos de Personal", href: "/personal" }] : [])
            ]}
          />
        </div>

      </aside>
    </>
  );
}

export default Sidebar;

import "./App.css";
import { instalarAutoDesplazar } from "./utils/autoDesplazar";

instalarAutoDesplazar();
import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";

import Login from "./pages/Login";
import OperadorPortal from "./pages/OperadorPortal";
import EquipoQR from "./pages/EquipoQR";
import FotosChecklist from "./pages/FotosChecklist";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./contexts/AuthContext";

import Dashboard from "./pages/Dashboard";

import Ventas from "./pages/Clientes/Ventas";
import Rentas from "./pages/Clientes/Rentas";
import Refacciones from "./pages/Clientes/Refacciones";

import Internos from "./pages/Mantenimientos/Internos";
import Externos from "./pages/Mantenimientos/Externos";
import Equipos from "./pages/Mantenimientos/Equipos";
import Alquileres from "./pages/Mantenimientos/Alquileres";

import Recepcionequipos from "./pages/Recepcion/Recepcionequipos";

import Asistencias from "./pages/Administracion/Asistencias";
import Bitacorafleteros from "./pages/Administracion/Bitacorafleteros";
import GestionClientes from "./pages/Administracion/Gestionclientes";
import ListaPrecios from "./pages/Administracion/ListaPrecios";
import ReporteHoras from "./pages/Administracion/ReporteHoras";
import GeneradorContratos from "./pages/Administracion/GeneradorContratos";
import OrdenesCompra from "./pages/Administracion/OrdenesCompra";

import Recordatorios from "./components/Recordatorios";
import CargasDiesel from "./pages/Administracion/CargasDiesel";
import Archivos from "./pages/Administracion/Archivos";
import Tareas from "./pages/Operaciones/Tareas";
import IndecoPortal from "./pages/Indeco/IndecoPortal";
import IndecoPieza from "./pages/Indeco/IndecoPieza";

// al cambiar de apartado, la página nueva empieza arriba (no donde se quedó la anterior)
function ArribaAlNavegar() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function App() {
  return (
    <BrowserRouter>
      <ArribaAlNavegar />
      <AuthProvider>
      <Routes>

        <Route path="/login" element={<Login />} />
        {/* operadores: entran con usuario y NIP (sin correo ni QR) a marcar su día */}
        <Route path="/operador" element={<OperadorPortal />} />
        <Route path="/e/:token" element={<EquipoQR />} />
        <Route path="/fotos/:token" element={<FotosChecklist />} />
        <Route path="/i/:token" element={<IndecoPieza />} />

        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />

        <Route path="/ventas" element={<ProtectedRoute><Ventas /></ProtectedRoute>} />
        <Route path="/rentas" element={<ProtectedRoute><Rentas /></ProtectedRoute>} />
        <Route path="/refacciones" element={<ProtectedRoute><Refacciones /></ProtectedRoute>} />

        <Route path="/internos" element={<ProtectedRoute><Internos /></ProtectedRoute>} />
        <Route path="/externos" element={<ProtectedRoute><Externos /></ProtectedRoute>} />
        <Route path="/equipos" element={<ProtectedRoute><Equipos /></ProtectedRoute>} />
        <Route path="/alquileres" element={<ProtectedRoute><Alquileres /></ProtectedRoute>} />

        <Route path="/recepcion" element={<ProtectedRoute><Recepcionequipos /></ProtectedRoute>} />

        <Route path="/asistencias" element={<ProtectedRoute><Asistencias /></ProtectedRoute>} />
        <Route path="/bitacora" element={<ProtectedRoute><Bitacorafleteros /></ProtectedRoute>} />
        <Route path="/clientes" element={<ProtectedRoute><GestionClientes /></ProtectedRoute>} />
        <Route path="/precios" element={<ProtectedRoute><ListaPrecios /></ProtectedRoute>} />
        <Route path="/horas" element={<ProtectedRoute><ReporteHoras /></ProtectedRoute>} />
        <Route path="/contratos" element={<ProtectedRoute><GeneradorContratos /></ProtectedRoute>} />
        <Route path="/ordenes" element={<ProtectedRoute><OrdenesCompra /></ProtectedRoute>} />
        <Route path="/diesel" element={<ProtectedRoute><CargasDiesel /></ProtectedRoute>} />
        <Route path="/magna" element={<Navigate to="/diesel" replace />} />
        {/* Documentos de Personal ahora vive en Asistencias → Colaboradores */}
        <Route path="/personal" element={<Navigate to="/asistencias" replace />} />
        <Route path="/archivos" element={<ProtectedRoute><Archivos /></ProtectedRoute>} />
        <Route path="/tareas" element={<ProtectedRoute><Tareas /></ProtectedRoute>} />
        <Route path="/indeco" element={<ProtectedRoute><IndecoPortal /></ProtectedRoute>} />
        <Route path="/indeco/:invId" element={<ProtectedRoute><IndecoPortal /></ProtectedRoute>} />

      </Routes>
      {/* chat del equipo y actividad en vivo: se muestra solo con sesión iniciada */}
      {/* chat flotante quitado a petición (el componente sigue en components/ChatFlotante.jsx) */}
      <Recordatorios />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
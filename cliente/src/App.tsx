import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import FormularioRegistro from "./componentes/FormularioRegistro";
import FormularioAcceso, { UsuarioSesion } from "./componentes/FormularioAcceso";
import PaginaTableros from "./paginas/PaginaTableros";
import PaginaTablero from "./paginas/PaginaTablero";
import { desconectarSocket } from "./servicios/socket";
import "./App.css";

function App() {
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  const [cargandoSesion, setCargandoSesion] = useState(true);
  const [saliendo, setSaliendo] = useState(false);
  const navegar = useNavigate();

  useEffect(() => {
    let activo = true;

    const recuperarSesion = async () => {
      try {
        const respuesta = await fetch("/api/usuarios/me", {
          credentials: "same-origin",
        });

        if (!activo) {
          return;
        }

        if (respuesta.ok) {
          const datos = (await respuesta.json()) as UsuarioSesion;
          setUsuario(datos);
        } else {
          setUsuario(null);
        }
      } catch {
        if (activo) {
          setUsuario(null);
        }
      } finally {
        if (activo) {
          setCargandoSesion(false);
        }
      }
    };

    recuperarSesion();

    return () => {
      activo = false;
    };
  }, []);

  const manejarCerrarSesion = async () => {
    setSaliendo(true);
    try {
      desconectarSocket();
      await fetch("/api/sesion", {
        method: "DELETE",
        credentials: "same-origin",
      });
      setUsuario(null);
      navegar("/acceso", { replace: true });
    } finally {
      setSaliendo(false);
    }
  };

  return (
    <main className="pagina">
      <header className="pagina__encabezado">
        <h1 className="pagina__titulo">Tablero Kanban</h1>

        {!cargandoSesion && (
          <nav className="pagina__nav" aria-label="Navegación principal">
            {usuario ? (
              <>
                <span className="pagina__usuario">
                  {usuario.nombre} ({usuario.correo})
                </span>
                <Link to="/tableros" className="pagina__boton-nav">
                  Mis tableros
                </Link>
                <button
                  type="button"
                  className="pagina__boton-nav pagina__boton-nav--peligro"
                  onClick={manejarCerrarSesion}
                  disabled={saliendo}
                >
                  {saliendo ? "Saliendo..." : "Cerrar sesión"}
                </button>
              </>
            ) : (
              <>
                <Link to="/acceso" className="pagina__boton-nav">
                  Iniciar sesión
                </Link>
                <Link to="/registro" className="pagina__boton-nav">
                  Crear cuenta
                </Link>
              </>
            )}
          </nav>
        )}
      </header>

      <section className="pagina__contenido" aria-label="Contenido principal">
        {cargandoSesion ? (
          <p>Comprobando sesión...</p>
        ) : usuario ? (
          <Routes>
            <Route
              path="/tableros"
              element={<PaginaTableros key={usuario.id} usuario={usuario} />}
            />
            <Route
              path="/tableros/:id"
              element={<PaginaTablero usuario={usuario} />}
            />
            <Route path="*" element={<Navigate to="/tableros" replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route
              path="/acceso"
              element={
                <FormularioAcceso
                  onAccesoExitoso={(usuarioAutenticado) => {
                    setUsuario(usuarioAutenticado);
                    navegar("/tableros", { replace: true });
                  }}
                />
              }
            />
            <Route path="/registro" element={<FormularioRegistro />} />
            <Route path="*" element={<Navigate to="/acceso" replace />} />
          </Routes>
        )}
      </section>
    </main>
  );
}

export default App;

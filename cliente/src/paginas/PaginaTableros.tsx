import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UsuarioSesion } from "../componentes/FormularioAcceso";
import { ErrorApi, solicitarApi } from "../servicios/api";
import "./PaginaTableros.css";

interface ResumenTablero {
  id: string;
  nombre: string;
  propietarioId: string;
  revision: number;
  creadoEn: string;
  actualizadoEn: string;
}

export interface PaginaTablerosProps {
  usuario: UsuarioSesion;
}

function PaginaTableros({ usuario }: PaginaTablerosProps) {
  const [tableros, setTableros] = useState<ResumenTablero[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [creando, setCreando] = useState(false);
  const [errorCrear, setErrorCrear] = useState("");
  const [requiereConsultarEstado, setRequiereConsultarEstado] = useState(false);

  const cargarTableros = useCallback(async (signal?: AbortSignal) => {
    setCargando(true);
    setErrorCarga("");
    try {
      const datos = await solicitarApi<ResumenTablero[]>("/api/tableros", {
        signal,
      });
      setTableros(datos);
      setRequiereConsultarEstado(false);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setErrorCarga(
        error instanceof ErrorApi
          ? error.message
          : "No se pudieron cargar tus tableros."
      );
    } finally {
      if (!signal?.aborted) {
        setCargando(false);
      }
    }
  }, []);

  useEffect(() => {
    const controlador = new AbortController();
    setTableros([]);
    void cargarTableros(controlador.signal);

    return () => {
      controlador.abort();
    };
  }, [usuario.id, cargarTableros]);

  const manejarCrearTablero = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (creando) {
      return;
    }

    const nombreLimpio = nombreNuevo.trim();
    if (!nombreLimpio) {
      setErrorCrear("El nombre del tablero es obligatorio.");
      return;
    }

    setErrorCrear("");
    setRequiereConsultarEstado(false);
    setCreando(true);

    try {
      const creado = await solicitarApi<ResumenTablero>("/api/tableros", {
        method: "POST",
        body: { nombre: nombreLimpio },
      });

      setTableros((actuales) => [...actuales, creado]);
      setNombreNuevo("");
    } catch (error) {
      if (error instanceof ErrorApi) {
        setErrorCrear(error.message);
        if (error.esErrorRed) {
          setRequiereConsultarEstado(true);
        }
      } else {
        setErrorCrear("No se pudo crear el tablero.");
      }
    } finally {
      setCreando(false);
    }
  };

  const tablerosPropios = tableros.filter(
    (tablero) => tablero.propietarioId === usuario.id
  );
  const tablerosCompartidos = tableros.filter(
    (tablero) => tablero.propietarioId !== usuario.id
  );

  return (
    <div className="mis-tableros">
      <section className="mis-tableros__crear" aria-label="Crear tablero">
        <h2 className="mis-tableros__subtitulo">Nuevo tablero</h2>
        <form
          className="mis-tableros__formulario"
          onSubmit={manejarCrearTablero}
          noValidate
        >
          <input
            type="text"
            className="mis-tableros__entrada"
            placeholder="Nombre del tablero"
            aria-label="Nombre del nuevo tablero"
            value={nombreNuevo}
            disabled={creando}
            onChange={(evento) => {
              setNombreNuevo(evento.target.value);
              if (errorCrear) {
                setErrorCrear("");
              }
            }}
          />
          <button
            type="submit"
            className="mis-tableros__boton"
            disabled={creando}
          >
            {creando ? "Creando..." : "Crear tablero"}
          </button>
        </form>
        {errorCrear && (
          <div className="mis-tableros__alerta" role="alert">
            <p className="mis-tableros__error">{errorCrear}</p>
            {requiereConsultarEstado && (
              <button
                type="button"
                className="mis-tableros__reintentar"
                onClick={() => void cargarTableros()}
              >
                Consultar estado del servidor
              </button>
            )}
          </div>
        )}
      </section>

      {cargando ? (
        <p className="mis-tableros__estado" role="status">
          Cargando tableros...
        </p>
      ) : errorCarga ? (
        <div className="mis-tableros__alerta" role="alert">
          <p className="mis-tableros__error">{errorCarga}</p>
          <button
            type="button"
            className="mis-tableros__reintentar"
            onClick={() => void cargarTableros()}
          >
            Reintentar
          </button>
        </div>
      ) : tableros.length === 0 ? (
        <p className="mis-tableros__vacio">
          Todavía no tienes tableros. Crea el primero arriba para empezar.
        </p>
      ) : (
        <div className="mis-tableros__secciones">
          <section className="mis-tableros__seccion">
            <h2 className="mis-tableros__subtitulo">
              Mis tableros ({tablerosPropios.length})
            </h2>
            {tablerosPropios.length === 0 ? (
              <p className="mis-tableros__vacio-seccion">
                Aún no has creado ningún tablero propio.
              </p>
            ) : (
              <ul className="mis-tableros__lista">
                {tablerosPropios.map((tablero) => (
                  <li key={tablero.id}>
                    <Link
                      to={`/tableros/${tablero.id}`}
                      className="mis-tableros__item"
                    >
                      <span className="mis-tableros__nombre">
                        {tablero.nombre}
                      </span>
                      <span className="mis-tableros__etiqueta mis-tableros__etiqueta--propio">
                        Propio
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mis-tableros__seccion">
            <h2 className="mis-tableros__subtitulo">
              Compartidos conmigo ({tablerosCompartidos.length})
            </h2>
            {tablerosCompartidos.length === 0 ? (
              <p className="mis-tableros__vacio-seccion">
                No tienes tableros compartidos por otros usuarios.
              </p>
            ) : (
              <ul className="mis-tableros__lista">
                {tablerosCompartidos.map((tablero) => (
                  <li key={tablero.id}>
                    <Link
                      to={`/tableros/${tablero.id}`}
                      className="mis-tableros__item"
                    >
                      <span className="mis-tableros__nombre">
                        {tablero.nombre}
                      </span>
                      <span className="mis-tableros__etiqueta mis-tableros__etiqueta--compartido">
                        Compartido
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default PaginaTableros;

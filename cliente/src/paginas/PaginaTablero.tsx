import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Tablero from "../componentes/Tablero";
import { UsuarioSesion } from "../componentes/FormularioAcceso";
import { DatosColumna } from "../datos/tableroInicial";
import { ErrorApi, solicitarApi } from "../servicios/api";
import { conectarSocket } from "../servicios/socket";
import "./PaginaTablero.css";

interface TableroDetalleApi {
  id: string;
  nombre: string;
  propietarioId: string;
  revision: number;
  columnas: DatosColumna[];
}

export interface PaginaTableroProps {
  usuario: UsuarioSesion;
}

function PaginaTablero({ usuario }: PaginaTableroProps) {
  const { id } = useParams<{ id: string }>();
  const navegar = useNavigate();

  const [tablero, setTablero] = useState<TableroDetalleApi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorOperacion, setErrorOperacion] = useState("");
  const [escrituraCortada, setEscrituraCortada] = useState(false);

  const [renombrandoTablero, setRenombrandoTablero] = useState(false);
  const [guardandoNombreTablero, setGuardandoNombreTablero] = useState(false);
  const [nombreTableroEditado, setNombreTableroEditado] = useState("");
  const [confirmandoEliminarTablero, setConfirmandoEliminarTablero] =
    useState(false);
  const [eliminandoTablero, setEliminandoTablero] = useState(false);

  const [correoInvitado, setCorreoInvitado] = useState("");
  const [invitando, setInvitando] = useState(false);
  const [mensajeInvitacion, setMensajeInvitacion] = useState("");
  const [errorInvitacion, setErrorInvitacion] = useState("");
  const [estadoConexion, setEstadoConexion] = useState<
    "conectando" | "conectado" | "desconectado" | "sincronizando"
  >("conectando");
  const revisionAplicadaRef = useRef(0);
  const revisionPendienteRef = useRef(0);
  const consultaEnCursoRef = useRef(false);
  const idConsultaRef = useRef(0);

  const aplicarTableroSiEsMasReciente = useCallback(
    (datos: TableroDetalleApi) => {
      if (datos.revision < revisionAplicadaRef.current) {
        return;
      }
      revisionAplicadaRef.current = datos.revision;
      setTablero(datos);
      setEscrituraCortada(false);
      setErrorOperacion("");
    },
    []
  );

  const recargarTableroConfirmado = useCallback(
    async (signal?: AbortSignal, forzar = false) => {
      if (!id) {
        return;
      }

      if (consultaEnCursoRef.current && !forzar) {
        return;
      }

      const miConsulta = ++idConsultaRef.current;
      consultaEnCursoRef.current = true;
      try {
        do {
          const revisionObjetivo = revisionPendienteRef.current;
          const datos = await solicitarApi<TableroDetalleApi>(
            `/api/tableros/${id}`,
            { signal }
          );
          aplicarTableroSiEsMasReciente(datos);
          if (
            revisionPendienteRef.current <=
            Math.max(datos.revision, revisionObjetivo)
          ) {
            revisionPendienteRef.current = 0;
          }
        } while (
          revisionPendienteRef.current > revisionAplicadaRef.current &&
          !signal?.aborted
        );
      } finally {
        if (idConsultaRef.current === miConsulta) {
          consultaEnCursoRef.current = false;
        }
      }
    },
    [id, aplicarTableroSiEsMasReciente]
  );

  const cargarInicial = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) {
        setErrorCarga("Identificador de tablero inválido.");
        setCargando(false);
        return;
      }

      setCargando(true);
      setErrorCarga("");
      try {
        await recargarTableroConfirmado(signal, true);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorCarga(
          err instanceof ErrorApi
            ? err.message
            : "No se pudo cargar el tablero."
        );
      } finally {
        if (!signal?.aborted) {
          setCargando(false);
        }
      }
    },
    [id, recargarTableroConfirmado]
  );

  useEffect(() => {
    const controlador = new AbortController();
    revisionAplicadaRef.current = 0;
    revisionPendienteRef.current = 0;
    setTablero(null);
    setErrorOperacion("");
    setEscrituraCortada(false);
    setRenombrandoTablero(false);
    setConfirmandoEliminarTablero(false);
    setMensajeInvitacion("");
    setErrorInvitacion("");

    void cargarInicial(controlador.signal);

    return () => {
      controlador.abort();
    };
  }, [id, cargarInicial]);

  useEffect(() => {
    if (!id || !tablero) {
      return;
    }

    const socket = conectarSocket();
    let desmontado = false;

    const unirseYSincronizar = () => {
      setEstadoConexion("sincronizando");
      socket.emit(
        "tablero:unirse",
        id,
        (respuesta: { ok: boolean; error?: string }) => {
          if (desmontado) {
            return;
          }

          if (!respuesta?.ok) {
            setEstadoConexion("desconectado");
            setErrorOperacion(
              respuesta?.error ?? "Sin permiso para sincronizar este tablero."
            );
            return;
          }

          void recargarTableroConfirmado()
            .then(() => {
              if (!desmontado) {
                setEstadoConexion("conectado");
              }
            })
            .catch(() => {
              if (!desmontado) {
                setEstadoConexion("desconectado");
              }
            });
        }
      );
    };

    const manejarDesconexion = () => {
      if (!desmontado) {
        setEstadoConexion("desconectado");
      }
    };

    const manejarTableroActualizado = (evento: {
      tableroId: string;
      revision: number;
    }) => {
      if (evento.tableroId !== id) {
        return;
      }
      if (evento.revision <= revisionAplicadaRef.current) {
        return;
      }
      revisionPendienteRef.current = Math.max(
        revisionPendienteRef.current,
        evento.revision
      );
      if (!consultaEnCursoRef.current) {
        void recargarTableroConfirmado();
      }
    };

    const manejarTableroEliminado = (evento: { tableroId: string }) => {
      if (evento.tableroId === id) {
        navegar("/tableros", { replace: true });
      }
    };

    socket.off("connect", unirseYSincronizar);
    socket.off("disconnect", manejarDesconexion);
    socket.off("tablero:actualizado", manejarTableroActualizado);
    socket.off("tablero:eliminado", manejarTableroEliminado);

    socket.on("connect", unirseYSincronizar);
    socket.on("disconnect", manejarDesconexion);
    socket.on("tablero:actualizado", manejarTableroActualizado);
    socket.on("tablero:eliminado", manejarTableroEliminado);

    if (socket.connected) {
      unirseYSincronizar();
    } else {
      setEstadoConexion("desconectado");
    }

    return () => {
      desmontado = true;
      socket.emit("tablero:salir");
      socket.off("connect", unirseYSincronizar);
      socket.off("disconnect", manejarDesconexion);
      socket.off("tablero:actualizado", manejarTableroActualizado);
      socket.off("tablero:eliminado", manejarTableroEliminado);
    };
  }, [id, tablero?.id, recargarTableroConfirmado, navegar]);

  const manejarErrorEscritura = (error: unknown, respaldo: string) => {
    if (error instanceof ErrorApi) {
      setErrorOperacion(error.message);
      if (error.esErrorRed || error.codigo === 409) {
        setEscrituraCortada(true);
      }
    } else {
      setErrorOperacion(respaldo);
    }
  };

  const consultarEstadoServidor = async () => {
    setSincronizando(true);
    try {
      await recargarTableroConfirmado();
    } catch (error) {
      manejarErrorEscritura(
        error,
        "Todavía no se puede consultar el estado del servidor."
      );
    } finally {
      setSincronizando(false);
    }
  };

  const esPropietario = tablero?.propietarioId === usuario.id;
  const escrituraBloqueada = estadoConexion !== "conectado";

  const manejarCrearTarjeta = async (
    columnaId: string,
    titulo: string,
    descripcion: string
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/columnas/${columnaId}/tarjetas`, {
        method: "POST",
        body: { titulo, descripcion },
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo crear la tarjeta.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarEditarTarjeta = async (
    _columnaId: string,
    tarjetaId: string,
    titulo: string,
    descripcion: string
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/tarjetas/${tarjetaId}`, {
        method: "PATCH",
        body: { titulo, descripcion },
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo actualizar la tarjeta.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarEliminarTarjeta = async (
    _columnaId: string,
    tarjetaId: string
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/tarjetas/${tarjetaId}`, {
        method: "DELETE",
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo eliminar la tarjeta.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarCrearColumna = async (nombre: string): Promise<boolean> => {
    if (!tablero) {
      return false;
    }

    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/tableros/${tablero.id}/columnas`, {
        method: "POST",
        body: { nombre },
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo crear la columna.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarRenombrarColumna = async (
    columnaId: string,
    nuevoNombre: string
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/columnas/${columnaId}`, {
        method: "PATCH",
        body: { nombre: nuevoNombre },
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo renombrar la columna.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarEliminarColumna = async (
    columnaId: string
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      await solicitarApi(`/api/columnas/${columnaId}`, {
        method: "DELETE",
      });
      await recargarTableroConfirmado();
      return true;
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo eliminar la columna.");
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarMoverTarjeta = async (
    tarjetaId: string,
    columnaDestinoId: string,
    indiceDestino: number,
    revisionEsperada: number
  ): Promise<boolean> => {
    setErrorOperacion("");
    setEscrituraCortada(false);
    setSincronizando(true);
    try {
      const tableroConfirmado = await solicitarApi<TableroDetalleApi>(
        `/api/tarjetas/${tarjetaId}/mover`,
        {
          method: "PATCH",
          body: { columnaDestinoId, indiceDestino, revisionEsperada },
        }
      );
      aplicarTableroSiEsMasReciente(tableroConfirmado);
      return true;
    } catch (error) {
      if (error instanceof ErrorApi && error.codigo === 409) {
        setErrorOperacion(error.message);
        await recargarTableroConfirmado(undefined, true);
        return false;
      }
      manejarErrorEscritura(
        error,
        "No se pudo guardar el movimiento. Se restauró el orden anterior."
      );
      return false;
    } finally {
      setSincronizando(false);
    }
  };

  const manejarRenombrarTablero = async (
    evento: FormEvent<HTMLFormElement>
  ) => {
    evento.preventDefault();
    if (!tablero || guardandoNombreTablero) {
      return;
    }

    const nombreLimpio = nombreTableroEditado.trim();
    if (!nombreLimpio) {
      setErrorOperacion("El nombre del tablero no puede estar vacío.");
      return;
    }

    setErrorOperacion("");
    setEscrituraCortada(false);
    setGuardandoNombreTablero(true);
    try {
      await solicitarApi(`/api/tableros/${tablero.id}`, {
        method: "PATCH",
        body: { nombre: nombreLimpio },
      });
      setRenombrandoTablero(false);
      await recargarTableroConfirmado();
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo renombrar el tablero.");
    } finally {
      setGuardandoNombreTablero(false);
    }
  };

  const manejarEliminarTablero = async () => {
    if (!tablero || eliminandoTablero) {
      return;
    }

    setErrorOperacion("");
    setEscrituraCortada(false);
    setEliminandoTablero(true);
    try {
      await solicitarApi(`/api/tableros/${tablero.id}`, {
        method: "DELETE",
      });
      navegar("/tableros", { replace: true });
    } catch (error) {
      manejarErrorEscritura(error, "No se pudo eliminar el tablero.");
      setEliminandoTablero(false);
    }
  };

  const manejarInvitar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!tablero || invitando) {
      return;
    }

    const correoLimpio = correoInvitado.trim();
    if (!correoLimpio) {
      setErrorInvitacion("Ingresa el correo del usuario a invitar.");
      setMensajeInvitacion("");
      return;
    }

    setInvitando(true);
    setErrorInvitacion("");
    setMensajeInvitacion("");

    try {
      const datos = await solicitarApi<{
        usuario?: { nombre: string; correo: string };
      }>(`/api/tableros/${tablero.id}/miembros`, {
        method: "POST",
        body: { correo: correoLimpio },
      });

      setCorreoInvitado("");
      setMensajeInvitacion(
        datos.usuario
          ? `Se invitó a ${datos.usuario.nombre} (${datos.usuario.correo}).`
          : "Usuario invitado correctamente."
      );
      await recargarTableroConfirmado();
    } catch (error) {
      setErrorInvitacion(
        error instanceof ErrorApi
          ? error.message
          : "No se pudo invitar al usuario."
      );
    } finally {
      setInvitando(false);
    }
  };

  return (
    <div className="pagina-tablero">
      <div className="pagina-tablero__barra">
        <Link to="/tableros" className="pagina-tablero__volver">
          ← Volver a mis tableros
        </Link>

        {tablero && (
          <div className="pagina-tablero__meta">
            {renombrandoTablero ? (
              <form
                className="pagina-tablero__form-inline"
                onSubmit={manejarRenombrarTablero}
                noValidate
              >
                <input
                  type="text"
                  className="pagina-tablero__entrada"
                  value={nombreTableroEditado}
                  disabled={guardandoNombreTablero}
                  onChange={(evento) =>
                    setNombreTableroEditado(evento.target.value)
                  }
                  aria-label="Nuevo nombre del tablero"
                  autoFocus
                />
                <button
                  type="submit"
                  className="pagina-tablero__btn pagina-tablero__btn--primario"
                  disabled={guardandoNombreTablero}
                >
                  {guardandoNombreTablero ? "Guardando..." : "Guardar"}
                </button>
                <button
                  type="button"
                  className="pagina-tablero__btn"
                  disabled={guardandoNombreTablero}
                  onClick={() => setRenombrandoTablero(false)}
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <>
                <h2 className="pagina-tablero__nombre">{tablero.nombre}</h2>
                <span className="pagina-tablero__revision">
                  Revisión #{tablero.revision}
                </span>
                <span className="pagina-tablero__revision">
                  {estadoConexion === "conectado"
                    ? "En vivo"
                    : estadoConexion === "sincronizando"
                    ? "Sincronizando..."
                    : "Desconectado"}
                </span>
                {sincronizando && (
                  <span className="pagina-tablero__sincro" role="status">
                    Guardando...
                  </span>
                )}

                {esPropietario && (
                  <div className="pagina-tablero__acciones-dueno">
                    <button
                      type="button"
                      className="pagina-tablero__btn"
                      disabled={escrituraBloqueada}
                      onClick={() => {
                        setNombreTableroEditado(tablero.nombre);
                        setConfirmandoEliminarTablero(false);
                        setRenombrandoTablero(true);
                      }}
                    >
                      Renombrar tablero
                    </button>

                    {confirmandoEliminarTablero ? (
                      <>
                        <button
                          type="button"
                          className="pagina-tablero__btn pagina-tablero__btn--peligro"
                          onClick={manejarEliminarTablero}
                          disabled={eliminandoTablero}
                        >
                          {eliminandoTablero
                            ? "Eliminando..."
                            : "Confirmar borrado"}
                        </button>
                        <button
                          type="button"
                          className="pagina-tablero__btn"
                          onClick={() => setConfirmandoEliminarTablero(false)}
                          disabled={eliminandoTablero}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="pagina-tablero__btn pagina-tablero__btn--peligro-suave"
                        disabled={escrituraBloqueada}
                        onClick={() => setConfirmandoEliminarTablero(true)}
                      >
                        Eliminar tablero
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {tablero && esPropietario && (
        <section
          className="pagina-tablero__invitar"
          aria-label="Invitar miembro al tablero"
        >
          <form
            className="pagina-tablero__form-inline"
            onSubmit={manejarInvitar}
            noValidate
          >
            <input
              type="email"
              className="pagina-tablero__entrada"
              placeholder="Invitar por correo electrónico..."
              aria-label="Correo del invitado"
              value={correoInvitado}
              disabled={invitando}
              onChange={(evento) => {
                setCorreoInvitado(evento.target.value);
                if (errorInvitacion) {
                  setErrorInvitacion("");
                }
              }}
            />
            <button
              type="submit"
              className="pagina-tablero__btn pagina-tablero__btn--primario"
              disabled={invitando || escrituraBloqueada}
            >
              {invitando ? "Invitando..." : "Invitar"}
            </button>
          </form>
          {errorInvitacion && (
            <p className="pagina-tablero__error-inline" role="alert">
              {errorInvitacion}
            </p>
          )}
          {mensajeInvitacion && (
            <p className="pagina-tablero__exito-inline" role="status">
              {mensajeInvitacion}
            </p>
          )}
        </section>
      )}

      {tablero && escrituraBloqueada && (
        <div className="pagina-tablero__error" role="alert">
          <span>
            {estadoConexion === "sincronizando"
              ? "Reconectando y recuperando el último estado del tablero..."
              : "Conexión perdida. Las ediciones están pausadas (tus borradores se conservan) hasta reconectar."}
          </span>
        </div>
      )}

      {errorOperacion && (
        <div className="pagina-tablero__error" role="alert">
          <span>{errorOperacion}</span>
          {escrituraCortada && (
            <button
              type="button"
              className="pagina-tablero__btn"
              onClick={() => void consultarEstadoServidor()}
              disabled={sincronizando}
            >
              {sincronizando
                ? "Consultando..."
                : "Consultar estado del servidor"}
            </button>
          )}
        </div>
      )}

      {cargando ? (
        <p className="pagina-tablero__estado" role="status">
          Cargando tablero...
        </p>
      ) : errorCarga ? (
        <div className="pagina-tablero__error" role="alert">
          <span>{errorCarga}</span>
          <button
            type="button"
            className="pagina-tablero__btn"
            onClick={() => void cargarInicial()}
          >
            Reintentar
          </button>
        </div>
      ) : tablero ? (
        <Tablero
          columnas={tablero.columnas}
          revision={tablero.revision}
          deshabilitarEscritura={escrituraBloqueada}
          onCrearColumna={manejarCrearColumna}
          onRenombrarColumna={manejarRenombrarColumna}
          onEliminarColumna={manejarEliminarColumna}
          onCrearTarjeta={manejarCrearTarjeta}
          onEditarTarjeta={manejarEditarTarjeta}
          onEliminarTarjeta={manejarEliminarTarjeta}
          onMoverTarjeta={manejarMoverTarjeta}
        />
      ) : null}
    </div>
  );
}

export default PaginaTablero;

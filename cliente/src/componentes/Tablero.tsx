import { FormEvent, useEffect, useRef, useState } from "react";
import {
  closestCorners,
  DndContext,
  DragCancelEvent,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import Columna, { PREFIJO_COLUMNA } from "./Columna";
import Tarjeta from "./Tarjeta";
import { DatosColumna } from "../datos/tableroInicial";
import "./Tablero.css";

export interface TableroProps {
  columnas: DatosColumna[];
  revision?: number;
  soloLectura?: boolean;
  deshabilitarEscritura?: boolean;
  onCrearColumna?: (nombre: string) => Promise<boolean>;
  onRenombrarColumna?: (
    columnaId: string,
    nuevoNombre: string
  ) => Promise<boolean>;
  onEliminarColumna?: (columnaId: string) => Promise<boolean>;
  onCrearTarjeta?: (
    columnaId: string,
    titulo: string,
    descripcion: string
  ) => Promise<boolean>;
  onEditarTarjeta?: (
    columnaId: string,
    tarjetaId: string,
    titulo: string,
    descripcion: string
  ) => Promise<boolean>;
  onEliminarTarjeta?: (
    columnaId: string,
    tarjetaId: string
  ) => Promise<boolean>;
  onMoverTarjeta?: (
    tarjetaId: string,
    columnaDestinoId: string,
    indiceDestino: number,
    revisionEsperada: number
  ) => Promise<boolean>;
}

function Tablero({
  columnas,
  revision = 1,
  soloLectura = false,
  deshabilitarEscritura = false,
  onCrearColumna,
  onRenombrarColumna,
  onEliminarColumna,
  onCrearTarjeta,
  onEditarTarjeta,
  onEliminarTarjeta,
  onMoverTarjeta,
}: TableroProps) {
  const [listaColumnas, setListaColumnas] = useState<DatosColumna[]>(columnas);
  const [creandoColumna, setCreandoColumna] = useState(false);
  const [guardandoColumna, setGuardandoColumna] = useState(false);
  const [nombreNuevaColumna, setNombreNuevaColumna] = useState("");
  const [errorNuevaColumna, setErrorNuevaColumna] = useState("");
  const [tarjetaActivaId, setTarjetaActivaId] = useState<string | null>(null);
  const revisionInicioArrastreRef = useRef(revision);

  useEffect(() => {
    setListaColumnas(columnas);
  }, [columnas]);

  const sensorRaton = useSensor(MouseSensor, {
    activationConstraint: {
      distance: 5,
    },
  });

  const sensorTactil = useSensor(TouchSensor, {
    activationConstraint: {
      delay: 250,
      tolerance: 5,
    },
  });

  const sensores = useSensors(sensorRaton, sensorTactil);

  const tarjetaActiva =
    tarjetaActivaId === null
      ? null
      : listaColumnas
          .flatMap((columna) => columna.tarjetas)
          .find((tarjeta) => tarjeta.id === tarjetaActivaId) ?? null;

  const manejarInicioArrastre = (evento: DragStartEvent) => {
    revisionInicioArrastreRef.current = revision;
    setTarjetaActivaId(String(evento.active.id));
  };

  const manejarFinArrastre = (evento: DragEndEvent) => {
    const { active, over } = evento;
    setTarjetaActivaId(null);

    if (!over) {
      return;
    }

    const origenId = String(active.id);
    const destinoRawId = String(over.id);
    const esDestinoColumna = destinoRawId.startsWith(PREFIJO_COLUMNA);

    const columnasActuales = listaColumnas;
    const columnaOrigen = columnasActuales.find((columna) =>
      columna.tarjetas.some((tarjeta) => tarjeta.id === origenId)
    );

    if (!columnaOrigen) {
      return;
    }

    const indiceOrigen = columnaOrigen.tarjetas.findIndex(
      (tarjeta) => tarjeta.id === origenId
    );

    if (indiceOrigen === -1) {
      return;
    }

    const tarjetaMovida = columnaOrigen.tarjetas[indiceOrigen];
    let columnaDestinoId = "";
    let indiceDestino = 0;
    let siguienteEstado: DatosColumna[] | null = null;

    if (esDestinoColumna) {
      columnaDestinoId = destinoRawId.slice(PREFIJO_COLUMNA.length);
      const columnaDestino = columnasActuales.find(
        (columna) => columna.id === columnaDestinoId
      );

      if (!columnaDestino) {
        return;
      }

      if (columnaOrigen.id === columnaDestinoId) {
        indiceDestino = columnaOrigen.tarjetas.length - 1;
        if (indiceDestino === indiceOrigen) {
          return;
        }
        siguienteEstado = columnasActuales.map((columna) =>
          columna.id === columnaOrigen.id
            ? {
                ...columna,
                tarjetas: arrayMove(
                  columna.tarjetas,
                  indiceOrigen,
                  indiceDestino
                ),
              }
            : columna
        );
      } else {
        indiceDestino = columnaDestino.tarjetas.length;
        siguienteEstado = columnasActuales.map((columna) => {
          if (columna.id === columnaOrigen.id) {
            return {
              ...columna,
              tarjetas: columna.tarjetas.filter(
                (tarjeta) => tarjeta.id !== origenId
              ),
            };
          }
          if (columna.id === columnaDestinoId) {
            return {
              ...columna,
              tarjetas: [...columna.tarjetas, tarjetaMovida],
            };
          }
          return columna;
        });
      }
    } else {
      if (origenId === destinoRawId) {
        return;
      }

      const columnaDestino = columnasActuales.find((columna) =>
        columna.tarjetas.some((tarjeta) => tarjeta.id === destinoRawId)
      );

      if (!columnaDestino) {
        return;
      }

      columnaDestinoId = columnaDestino.id;
      const indiceSobre = columnaDestino.tarjetas.findIndex(
        (tarjeta) => tarjeta.id === destinoRawId
      );

      if (indiceSobre === -1) {
        return;
      }

      if (columnaOrigen.id === columnaDestino.id) {
        indiceDestino = indiceSobre;
        siguienteEstado = columnasActuales.map((columna) =>
          columna.id === columnaOrigen.id
            ? {
                ...columna,
                tarjetas: arrayMove(
                  columna.tarjetas,
                  indiceOrigen,
                  indiceSobre
                ),
              }
            : columna
        );
      } else {
        const rectActivo =
          active.rect.current.translated ?? active.rect.current.initial;
        const centroActivoY = rectActivo
          ? rectActivo.top + rectActivo.height / 2
          : 0;
        const centroDestinoY = over.rect.top + over.rect.height / 2;
        const insertarDespues = rectActivo
          ? centroActivoY > centroDestinoY
          : false;
        indiceDestino = insertarDespues ? indiceSobre + 1 : indiceSobre;

        siguienteEstado = columnasActuales.map((columna) => {
          if (columna.id === columnaOrigen.id) {
            return {
              ...columna,
              tarjetas: columna.tarjetas.filter(
                (tarjeta) => tarjeta.id !== origenId
              ),
            };
          }
          if (columna.id === columnaDestino.id) {
            const nuevasTarjetas = [...columna.tarjetas];
            nuevasTarjetas.splice(indiceDestino, 0, tarjetaMovida);
            return {
              ...columna,
              tarjetas: nuevasTarjetas,
            };
          }
          return columna;
        });
      }
    }

    if (!siguienteEstado) {
      return;
    }

    const estadoAnteriorConfirmado = columnasActuales;
    setListaColumnas(siguienteEstado);

    if (onMoverTarjeta) {
      void onMoverTarjeta(
        origenId,
        columnaDestinoId,
        indiceDestino,
        revisionInicioArrastreRef.current
      ).then((confirmado) => {
        if (!confirmado) {
          setListaColumnas(estadoAnteriorConfirmado);
        }
      });
    }
  };

  const manejarCancelarArrastre = (_evento: DragCancelEvent) => {
    setTarjetaActivaId(null);
  };

  const manejarCrearColumna = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (guardandoColumna) {
      return;
    }

    const nombreLimpio = nombreNuevaColumna.trim();
    if (!nombreLimpio) {
      setErrorNuevaColumna("El nombre de la columna es obligatorio.");
      return;
    }

    setGuardandoColumna(true);
    try {
      if (onCrearColumna) {
        const ok = await onCrearColumna(nombreLimpio);
        if (!ok) {
          return;
        }
      } else {
        const nuevaColumna: DatosColumna = {
          id: crypto.randomUUID(),
          nombre: nombreLimpio,
          tarjetas: [],
        };
        setListaColumnas((columnasActuales) => [
          ...columnasActuales,
          nuevaColumna,
        ]);
      }

      setNombreNuevaColumna("");
      setErrorNuevaColumna("");
      setCreandoColumna(false);
    } finally {
      setGuardandoColumna(false);
    }
  };

  const manejarRenombrarColumna = async (
    columnaId: string,
    nuevoNombre: string
  ): Promise<boolean> => {
    if (onRenombrarColumna) {
      return onRenombrarColumna(columnaId, nuevoNombre);
    }

    setListaColumnas((columnasActuales) =>
      columnasActuales.map((columna) =>
        columna.id === columnaId
          ? { ...columna, nombre: nuevoNombre }
          : columna
      )
    );
    return true;
  };

  const manejarEliminarColumna = async (
    columnaId: string
  ): Promise<boolean> => {
    if (onEliminarColumna) {
      return onEliminarColumna(columnaId);
    }

    setListaColumnas((columnasActuales) =>
      columnasActuales.filter(
        (columna) => !(columna.id === columnaId && columna.tarjetas.length === 0)
      )
    );
    return true;
  };

  const manejarCrearTarjeta = async (
    columnaId: string,
    titulo: string,
    descripcion: string
  ): Promise<boolean> => {
    if (onCrearTarjeta) {
      return onCrearTarjeta(columnaId, titulo, descripcion);
    }

    const nuevaTarjeta = {
      id: crypto.randomUUID(),
      titulo,
      descripcion,
    };

    setListaColumnas((columnasActuales) =>
      columnasActuales.map((columna) =>
        columna.id === columnaId
          ? { ...columna, tarjetas: [...columna.tarjetas, nuevaTarjeta] }
          : columna
      )
    );
    return true;
  };

  const manejarEditarTarjeta = async (
    columnaId: string,
    tarjetaId: string,
    titulo: string,
    descripcion: string
  ): Promise<boolean> => {
    if (onEditarTarjeta) {
      return onEditarTarjeta(columnaId, tarjetaId, titulo, descripcion);
    }

    setListaColumnas((columnasActuales) =>
      columnasActuales.map((columna) =>
        columna.id === columnaId
          ? {
              ...columna,
              tarjetas: columna.tarjetas.map((tarjeta) =>
                tarjeta.id === tarjetaId
                  ? { ...tarjeta, titulo, descripcion }
                  : tarjeta
              ),
            }
          : columna
      )
    );
    return true;
  };

  const manejarEliminarTarjeta = async (
    columnaId: string,
    tarjetaId: string
  ): Promise<boolean> => {
    if (onEliminarTarjeta) {
      return onEliminarTarjeta(columnaId, tarjetaId);
    }

    setListaColumnas((columnasActuales) =>
      columnasActuales.map((columna) =>
        columna.id === columnaId
          ? {
              ...columna,
              tarjetas: columna.tarjetas.filter(
                (tarjeta) => tarjeta.id !== tarjetaId
              ),
            }
          : columna
      )
    );
    return true;
  };

  return (
    <DndContext
      sensors={sensores}
      collisionDetection={closestCorners}
      autoScroll={{
        threshold: { x: 0.2, y: 0.2 },
        acceleration: 10,
      }}
      onDragStart={manejarInicioArrastre}
      onDragEnd={manejarFinArrastre}
      onDragCancel={manejarCancelarArrastre}
    >
      <div className="tablero" role="region" aria-label="Columnas del tablero">
        {listaColumnas.map((columna) => (
          <Columna
            key={columna.id}
            id={columna.id}
            titulo={columna.nombre}
            tarjetas={columna.tarjetas}
            soloLectura={soloLectura}
            deshabilitarEscritura={deshabilitarEscritura}
            onCrearTarjeta={(titulo, descripcion) =>
              manejarCrearTarjeta(columna.id, titulo, descripcion)
            }
            onEditarTarjeta={(tarjetaId, titulo, descripcion) =>
              manejarEditarTarjeta(columna.id, tarjetaId, titulo, descripcion)
            }
            onEliminarTarjeta={(tarjetaId) =>
              manejarEliminarTarjeta(columna.id, tarjetaId)
            }
            onRenombrarColumna={(nuevoNombre) =>
              manejarRenombrarColumna(columna.id, nuevoNombre)
            }
            onEliminarColumna={() => manejarEliminarColumna(columna.id)}
          />
        ))}

        {!soloLectura && (
          <div className="tablero__nueva-columna">
            {creandoColumna ? (
              <form
                className="tablero__form-columna"
                onSubmit={manejarCrearColumna}
                noValidate
              >
                <input
                  type="text"
                  className="tablero__entrada-columna"
                  placeholder="Nombre de la columna *"
                  aria-label="Nombre de la nueva columna"
                  value={nombreNuevaColumna}
                  disabled={guardandoColumna}
                  onChange={(evento) => {
                    setNombreNuevaColumna(evento.target.value);
                    if (errorNuevaColumna) {
                      setErrorNuevaColumna("");
                    }
                  }}
                  autoFocus
                />
                {errorNuevaColumna && (
                  <p className="tablero__error-columna" role="alert">
                    {errorNuevaColumna}
                  </p>
                )}
                <div className="tablero__acciones-columna">
                  <button
                    type="submit"
                    className="tablero__btn-columna tablero__btn-columna--primario"
                    disabled={guardandoColumna || deshabilitarEscritura}
                  >
                    {guardandoColumna ? "Guardando..." : "Guardar"}
                  </button>
                  <button
                    type="button"
                    className="tablero__btn-columna"
                    disabled={guardandoColumna}
                    onClick={() => {
                      setNombreNuevaColumna("");
                      setErrorNuevaColumna("");
                      setCreandoColumna(false);
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="tablero__boton-agregar-columna"
                disabled={deshabilitarEscritura}
                onClick={() => setCreandoColumna(true)}
              >
                + Añadir columna
              </button>
            )}
          </div>
        )}
      </div>

      <DragOverlay>
        {tarjetaActiva ? (
          <Tarjeta
            titulo={tarjetaActiva.titulo}
            descripcion={tarjetaActiva.descripcion}
            esOverlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default Tablero;

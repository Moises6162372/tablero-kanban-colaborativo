import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import "./Tarjeta.css";

export interface TarjetaProps {
  id?: string;
  titulo: string;
  descripcion: string;
  esOverlay?: boolean;
  soloLectura?: boolean;
  deshabilitarEscritura?: boolean;
  onEditar?: () => void;
  onEliminar?: () => void;
}

function Tarjeta({
  id,
  titulo,
  descripcion,
  esOverlay = false,
  soloLectura = false,
  deshabilitarEscritura = false,
  onEditar,
  onEliminar,
}: TarjetaProps) {
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: id ?? "tarjeta-overlay",
    disabled: esOverlay || soloLectura || deshabilitarEscritura || !id,
  });

  const estiloArrastre = esOverlay
    ? undefined
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const clasesTarjeta = [
    "tarjeta",
    isDragging && !esOverlay ? "tarjeta--arrastrando" : "",
    esOverlay ? "tarjeta--overlay" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article
      ref={esOverlay ? undefined : setNodeRef}
      style={estiloArrastre}
      className={clasesTarjeta}
    >
      <div className="tarjeta__encabezado">
        <h2 className="tarjeta__titulo">{titulo}</h2>
        {!soloLectura && (id || esOverlay) && (
          <button
            type="button"
            className="tarjeta__asa"
            aria-label="Arrastrar tarjeta"
            title="Arrastrar tarjeta"
            disabled={deshabilitarEscritura}
            {...(esOverlay ? {} : attributes)}
            {...(esOverlay ? {} : listeners)}
          >
            ⋮⋮
          </button>
        )}
      </div>

      {descripcion && <p className="tarjeta__descripcion">{descripcion}</p>}

      {!esOverlay && !soloLectura && (onEditar || onEliminar) && (
        <div className="tarjeta__pie">
          {confirmandoEliminar ? (
            <div className="tarjeta__confirmacion" role="alert">
              <span className="tarjeta__confirmacion-texto">
                ¿Eliminar esta tarjeta?
              </span>
              <div className="tarjeta__acciones">
                <button
                  type="button"
                  className="tarjeta__boton tarjeta__boton--peligro"
                  disabled={deshabilitarEscritura}
                  onClick={() => {
                    setConfirmandoEliminar(false);
                    onEliminar?.();
                  }}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  className="tarjeta__boton"
                  onClick={() => setConfirmandoEliminar(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="tarjeta__acciones">
              {onEditar && (
                <button
                  type="button"
                  className="tarjeta__boton"
                  disabled={deshabilitarEscritura}
                  onClick={onEditar}
                >
                  Editar
                </button>
              )}
              {onEliminar && (
                <button
                  type="button"
                  className="tarjeta__boton tarjeta__boton--peligro-suave"
                  disabled={deshabilitarEscritura}
                  onClick={() => setConfirmandoEliminar(true)}
                >
                  Eliminar
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default Tarjeta;

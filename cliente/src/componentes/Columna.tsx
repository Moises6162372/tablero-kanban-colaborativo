import { FormEvent, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import Tarjeta from "./Tarjeta";
import FormularioTarjeta from "./FormularioTarjeta";
import "./Columna.css";

export const PREFIJO_COLUMNA = "columna:";

export interface DatosTarjeta {
  id: string;
  titulo: string;
  descripcion: string;
}

export interface ColumnaProps {
  id: string;
  titulo: string;
  tarjetas: DatosTarjeta[];
  soloLectura?: boolean;
  deshabilitarEscritura?: boolean;
  onCrearTarjeta: (titulo: string, descripcion: string) => Promise<boolean>;
  onEditarTarjeta: (
    tarjetaId: string,
    titulo: string,
    descripcion: string
  ) => Promise<boolean>;
  onEliminarTarjeta: (tarjetaId: string) => Promise<boolean>;
  onRenombrarColumna: (nuevoNombre: string) => Promise<boolean>;
  onEliminarColumna: () => Promise<boolean>;
}

function Columna({
  id,
  titulo,
  tarjetas,
  soloLectura = false,
  deshabilitarEscritura = false,
  onCrearTarjeta,
  onEditarTarjeta,
  onEliminarTarjeta,
  onRenombrarColumna,
  onEliminarColumna,
}: ColumnaProps) {
  const [mostrarFormularioCrear, setMostrarFormularioCrear] = useState(false);
  const [tarjetaEditandoId, setTarjetaEditandoId] = useState<string | null>(
    null
  );
  const [renombrando, setRenombrando] = useState(false);
  const [nombreEditado, setNombreEditado] = useState(titulo);
  const [errorNombre, setErrorNombre] = useState("");
  const [guardandoNombre, setGuardandoNombre] = useState(false);
  const [avisoEliminar, setAvisoEliminar] = useState("");

  const { setNodeRef, isOver } = useDroppable({
    id: `${PREFIJO_COLUMNA}${id}`,
    data: {
      tipo: "columna",
      columnaId: id,
    },
  });

  const manejarGuardarNombre = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (guardandoNombre) {
      return;
    }

    const nombreLimpio = nombreEditado.trim();
    if (!nombreLimpio) {
      setErrorNombre("El nombre de la columna es obligatorio.");
      return;
    }

    setGuardandoNombre(true);
    try {
      const ok = await onRenombrarColumna(nombreLimpio);
      if (ok) {
        setErrorNombre("");
        setRenombrando(false);
      }
    } finally {
      setGuardandoNombre(false);
    }
  };

  const manejarIntentoEliminarColumna = () => {
    if (tarjetas.length > 0) {
      setAvisoEliminar(
        "Mueve o elimina las tarjetas antes de borrar esta columna."
      );
      return;
    }

    setAvisoEliminar("");
    void onEliminarColumna();
  };

  return (
    <section
      ref={setNodeRef}
      className={`columna${isOver ? " columna--destino" : ""}`}
      aria-label={titulo}
    >
      <header className="columna__encabezado">
        {renombrando ? (
          <form
            className="columna__form-renombrar"
            onSubmit={manejarGuardarNombre}
            noValidate
          >
            <input
              type="text"
              className="columna__entrada-nombre"
              aria-label="Nuevo nombre de la columna"
              value={nombreEditado}
              disabled={guardandoNombre}
              onChange={(evento) => {
                setNombreEditado(evento.target.value);
                if (errorNombre) {
                  setErrorNombre("");
                }
              }}
              autoFocus
            />
            {errorNombre && (
              <p className="columna__error" role="alert">
                {errorNombre}
              </p>
            )}
            <div className="columna__acciones-renombrar">
              <button
                type="submit"
                className="columna__btn columna__btn--primario"
                disabled={guardandoNombre || deshabilitarEscritura}
              >
                {guardandoNombre ? "Guardando..." : "Guardar"}
              </button>
              <button
                type="button"
                className="columna__btn"
                disabled={guardandoNombre}
                onClick={() => {
                  setNombreEditado(titulo);
                  setErrorNombre("");
                  setRenombrando(false);
                }}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="columna__encabezado-superior">
              <h2 className="columna__titulo">{titulo}</h2>
              <span className="columna__contador">{tarjetas.length}</span>
            </div>
            {!soloLectura && (
              <div className="columna__acciones-encabezado">
                <button
                  type="button"
                  className="columna__btn"
                  disabled={deshabilitarEscritura}
                  onClick={() => {
                    setNombreEditado(titulo);
                    setErrorNombre("");
                    setAvisoEliminar("");
                    setRenombrando(true);
                  }}
                >
                  Renombrar
                </button>
                <button
                  type="button"
                  className="columna__btn columna__btn--peligro-suave"
                  disabled={deshabilitarEscritura}
                  onClick={manejarIntentoEliminarColumna}
                >
                  Eliminar
                </button>
              </div>
            )}
          </>
        )}
      </header>

      {avisoEliminar && tarjetas.length > 0 && (
        <div className="columna__aviso" role="alert">
          <span>{avisoEliminar}</span>
          <button
            type="button"
            className="columna__aviso-cerrar"
            onClick={() => setAvisoEliminar("")}
            aria-label="Cerrar aviso"
          >
            ×
          </button>
        </div>
      )}

      <SortableContext
        items={tarjetas.map((tarjeta) => tarjeta.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="columna__lista">
          {tarjetas.length === 0 ? (
            <p className="columna__vacia">Sin tarjetas</p>
          ) : (
            tarjetas.map((tarjeta) =>
              tarjetaEditandoId === tarjeta.id ? (
                <FormularioTarjeta
                  key={tarjeta.id}
                  tituloInicial={tarjeta.titulo}
                  descripcionInicial={tarjeta.descripcion}
                  deshabilitado={deshabilitarEscritura}
                  onGuardar={async (nuevoTitulo, nuevaDescripcion) => {
                    const ok = await onEditarTarjeta(
                      tarjeta.id,
                      nuevoTitulo,
                      nuevaDescripcion
                    );
                    if (ok) {
                      setTarjetaEditandoId(null);
                    }
                    return ok;
                  }}
                  onCancelar={() => setTarjetaEditandoId(null)}
                />
              ) : (
                <Tarjeta
                  key={tarjeta.id}
                  id={tarjeta.id}
                  titulo={tarjeta.titulo}
                  descripcion={tarjeta.descripcion}
                  soloLectura={soloLectura}
                  deshabilitarEscritura={deshabilitarEscritura}
                  onEditar={() => {
                    setMostrarFormularioCrear(false);
                    setTarjetaEditandoId(tarjeta.id);
                  }}
                  onEliminar={() => {
                    setAvisoEliminar("");
                    void onEliminarTarjeta(tarjeta.id);
                  }}
                />
              )
            )
          )}
        </div>
      </SortableContext>

      {!soloLectura &&
        (mostrarFormularioCrear ? (
          <FormularioTarjeta
            deshabilitado={deshabilitarEscritura}
            onGuardar={async (tituloNuevo, descripcionNueva) => {
              const ok = await onCrearTarjeta(tituloNuevo, descripcionNueva);
              if (ok) {
                setMostrarFormularioCrear(false);
              }
              return ok;
            }}
            onCancelar={() => setMostrarFormularioCrear(false)}
          />
        ) : (
          <button
            type="button"
            className="columna__boton-agregar"
            disabled={deshabilitarEscritura}
            onClick={() => {
              setTarjetaEditandoId(null);
              setMostrarFormularioCrear(true);
            }}
          >
            + Añadir tarjeta
          </button>
        ))}
    </section>
  );
}

export default Columna;

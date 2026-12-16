import { FormEvent, useState } from "react";
import "./FormularioTarjeta.css";

export interface FormularioTarjetaProps {
  tituloInicial?: string;
  descripcionInicial?: string;
  deshabilitado?: boolean;
  onGuardar: (
    titulo: string,
    descripcion: string
  ) => Promise<boolean | void> | boolean | void;
  onCancelar: () => void;
}

function FormularioTarjeta({
  tituloInicial = "",
  descripcionInicial = "",
  deshabilitado = false,
  onGuardar,
  onCancelar,
}: FormularioTarjetaProps) {
  const [titulo, setTitulo] = useState(tituloInicial);
  const [descripcion, setDescripcion] = useState(descripcionInicial);
  const [errorTitulo, setErrorTitulo] = useState("");
  const [enviando, setEnviando] = useState(false);

  const manejarEnvio = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (enviando || deshabilitado) {
      return;
    }

    const tituloLimpio = titulo.trim();
    const descripcionLimpia = descripcion.trim();

    if (!tituloLimpio) {
      setErrorTitulo("El título es obligatorio.");
      return;
    }

    setEnviando(true);
    try {
      await onGuardar(tituloLimpio, descripcionLimpia);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="formulario-tarjeta" onSubmit={manejarEnvio} noValidate>
      <div className="formulario-tarjeta__campo">
        <input
          type="text"
          className="formulario-tarjeta__entrada"
          placeholder="Título de la tarjeta *"
          aria-label="Título de la tarjeta"
          value={titulo}
          disabled={enviando}
          onChange={(evento) => {
            setTitulo(evento.target.value);
            if (errorTitulo) {
              setErrorTitulo("");
            }
          }}
          autoFocus
        />
        {errorTitulo && (
          <p className="formulario-tarjeta__error" role="alert">
            {errorTitulo}
          </p>
        )}
      </div>

      <div className="formulario-tarjeta__campo">
        <textarea
          className="formulario-tarjeta__area"
          placeholder="Descripción (opcional)"
          aria-label="Descripción de la tarjeta"
          rows={3}
          value={descripcion}
          disabled={enviando}
          onChange={(evento) => setDescripcion(evento.target.value)}
        />
      </div>

      <div className="formulario-tarjeta__acciones">
        <button
          type="submit"
          className="formulario-tarjeta__boton formulario-tarjeta__boton--primario"
          disabled={enviando || deshabilitado}
        >
          {enviando ? "Guardando..." : "Guardar"}
        </button>
        <button
          type="button"
          className="formulario-tarjeta__boton formulario-tarjeta__boton--secundario"
          onClick={onCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export default FormularioTarjeta;

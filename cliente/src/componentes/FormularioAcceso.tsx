import { FormEvent, useState } from "react";
import "./FormularioAcceso.css";

export interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
}

export interface FormularioAccesoProps {
  onAccesoExitoso: (usuario: UsuarioSesion) => void;
}

function FormularioAcceso({ onAccesoExitoso }: FormularioAccesoProps) {
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  const manejarEnvio = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setError("");
    setEnviando(true);

    try {
      const respuesta = await fetch("/api/sesion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          correo,
          contrasena,
        }),
      });

      const datos = (await respuesta.json()) as
        | UsuarioSesion
        | { error?: string };

      if (!respuesta.ok) {
        const mensaje =
          "error" in datos && datos.error
            ? datos.error
            : `Error al iniciar sesión (${respuesta.status}).`;
        setError(mensaje);
        return;
      }

      setCorreo("");
      setContrasena("");
      onAccesoExitoso(datos as UsuarioSesion);
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="acceso" aria-label="Inicio de sesión">
      <h2 className="acceso__titulo">Iniciar sesión</h2>

      <form className="acceso__formulario" onSubmit={manejarEnvio} noValidate>
        <label className="acceso__campo">
          <span className="acceso__etiqueta">Correo electrónico</span>
          <input
            type="email"
            className="acceso__entrada"
            value={correo}
            onChange={(evento) => setCorreo(evento.target.value)}
            placeholder="tu@correo.com"
            autoComplete="email"
            required
          />
        </label>

        <label className="acceso__campo">
          <span className="acceso__etiqueta">Contraseña</span>
          <input
            type="password"
            className="acceso__entrada"
            value={contrasena}
            onChange={(evento) => setContrasena(evento.target.value)}
            placeholder="Tu contraseña"
            autoComplete="current-password"
            required
          />
        </label>

        <button type="submit" className="acceso__boton" disabled={enviando}>
          {enviando ? "Ingresando..." : "Iniciar sesión"}
        </button>
      </form>

      {error && (
        <p className="acceso__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export default FormularioAcceso;

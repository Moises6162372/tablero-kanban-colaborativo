import { FormEvent, useState } from "react";
import "./FormularioRegistro.css";

interface UsuarioPublico {
  id: string;
  nombre: string;
  correo: string;
  creadoEn: string;
}

function FormularioRegistro() {
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [usuarioCreado, setUsuarioCreado] = useState<UsuarioPublico | null>(
    null
  );

  const manejarEnvio = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setError("");
    setUsuarioCreado(null);
    setEnviando(true);

    try {
      const respuesta = await fetch("/api/usuarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre,
          correo,
          contrasena,
        }),
      });

      const datos = (await respuesta.json()) as
        | UsuarioPublico
        | { error?: string };

      if (!respuesta.ok) {
        const mensaje =
          "error" in datos && datos.error
            ? datos.error
            : `Error al registrar (${respuesta.status}).`;
        setError(mensaje);
        return;
      }

      setUsuarioCreado(datos as UsuarioPublico);
      setNombre("");
      setCorreo("");
      setContrasena("");
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="registro" aria-label="Registro de usuario">
      <h2 className="registro__titulo">Crear cuenta</h2>

      <form className="registro__formulario" onSubmit={manejarEnvio} noValidate>
        <label className="registro__campo">
          <span className="registro__etiqueta">Nombre</span>
          <input
            type="text"
            className="registro__entrada"
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            placeholder="Tu nombre"
            autoComplete="name"
            required
          />
        </label>

        <label className="registro__campo">
          <span className="registro__etiqueta">Correo electrónico</span>
          <input
            type="email"
            className="registro__entrada"
            value={correo}
            onChange={(evento) => setCorreo(evento.target.value)}
            placeholder="tu@correo.com"
            autoComplete="email"
            required
          />
        </label>

        <label className="registro__campo">
          <span className="registro__etiqueta">Contraseña</span>
          <input
            type="password"
            className="registro__entrada"
            value={contrasena}
            onChange={(evento) => setContrasena(evento.target.value)}
            placeholder="Mínimo 8 caracteres"
            autoComplete="new-password"
            required
          />
        </label>

        <button
          type="submit"
          className="registro__boton"
          disabled={enviando}
        >
          {enviando ? "Registrando..." : "Crear cuenta"}
        </button>
      </form>

      {error && (
        <p className="registro__mensaje registro__mensaje--error" role="alert">
          {error}
        </p>
      )}

      {usuarioCreado && (
        <div
          className="registro__mensaje registro__mensaje--exito"
          role="status"
        >
          <p className="registro__exito-titulo">
            Cuenta creada correctamente.
          </p>
          <p className="registro__exito-detalle">
            <strong>Nombre:</strong> {usuarioCreado.nombre}
            <br />
            <strong>Correo:</strong> {usuarioCreado.correo}
            <br />
            <strong>ID:</strong> {usuarioCreado.id}
          </p>
        </div>
      )}
    </section>
  );
}

export default FormularioRegistro;

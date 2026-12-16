export class ErrorApi extends Error {
  codigo: number | null;
  esErrorRed: boolean;

  constructor(mensaje: string, codigo: number | null, esErrorRed = false) {
    super(mensaje);
    this.name = "ErrorApi";
    this.codigo = codigo;
    this.esErrorRed = esErrorRed;
  }
}

function mensajePorCodigo(codigo: number, mensajeServidor?: string): string {
  if (mensajeServidor && mensajeServidor.trim()) {
    return mensajeServidor;
  }

  switch (codigo) {
    case 401:
      return "Tu sesión expiró o no estás autenticado. Inicia sesión nuevamente.";
    case 403:
      return "No tienes permiso para realizar esta acción.";
    case 404:
      return "El recurso solicitado no existe o fue eliminado.";
    case 409:
      return "Conflicto al guardar. Consulta el estado actual e inténtalo de nuevo.";
    default:
      return `Error del servidor (${codigo}).`;
  }
}

export interface OpcionesSolicitud {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

export async function solicitarApi<T>(
  url: string,
  opciones: OpcionesSolicitud = {}
): Promise<T> {
  const { method = "GET", body, signal } = opciones;

  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ErrorApi(
      "No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo.",
      null,
      true
    );
  }

  if (respuesta.status === 204) {
    return undefined as T;
  }

  let datos: unknown = null;
  const tipoContenido = respuesta.headers.get("content-type") ?? "";
  if (tipoContenido.includes("application/json")) {
    try {
      datos = await respuesta.json();
    } catch {
      datos = null;
    }
  }

  if (!respuesta.ok) {
    const mensajeServidor =
      datos && typeof datos === "object" && "error" in datos && typeof datos.error === "string"
        ? datos.error
        : undefined;

    if (respuesta.status >= 500 && !mensajeServidor) {
      throw new ErrorApi(
        "El servidor no respondió correctamente. Consulta el estado antes de reintentar.",
        respuesta.status,
        true
      );
    }

    throw new ErrorApi(
      mensajePorCodigo(respuesta.status, mensajeServidor),
      respuesta.status,
      false
    );
  }

  return datos as T;
}

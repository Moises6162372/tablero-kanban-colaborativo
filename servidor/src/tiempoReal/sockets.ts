import { Server as ServidorHttp } from "node:http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { NOMBRE_COOKIE_SESION } from "../rutas/sesion.js";
import { verificarAccesoTablero } from "../autorizacion/permisosTablero.js";

const PREFIJO_SALA = "tablero:";

let ioActivo: Server | null = null;

function obtenerOrigenPermitido(): string {
  return (process.env.ORIGEN_CLIENTE || "http://localhost:5173").replace(
    /\/$/,
    ""
  );
}

function obtenerClaveJwt(): string {
  const clave = process.env.JWT_SECRET;
  if (!clave || clave.trim().length < 16) {
    throw new Error("Falta configurar JWT_SECRET en las variables de entorno.");
  }
  return clave;
}

function extraerCookie(
  cabeceraCookie: string | undefined,
  nombre: string
): string | null {
  if (!cabeceraCookie) {
    return null;
  }

  const partes = cabeceraCookie.split(";");
  for (const parte of partes) {
    const [clave, ...resto] = parte.trim().split("=");
    if (clave === nombre) {
      return decodeURIComponent(resto.join("="));
    }
  }
  return null;
}

export function emitirTableroActualizado(
  tableroId: string,
  revision: number
): void {
  if (!ioActivo) {
    return;
  }

  ioActivo.to(`${PREFIJO_SALA}${tableroId}`).emit("tablero:actualizado", {
    tableroId,
    revision,
  });
}

export function emitirTableroEliminado(tableroId: string): void {
  if (!ioActivo) {
    return;
  }

  ioActivo.to(`${PREFIJO_SALA}${tableroId}`).emit("tablero:eliminado", {
    tableroId,
  });
}

export function configurarSockets(servidorHttp: ServidorHttp) {
  const origenPermitido = obtenerOrigenPermitido();

  const io = new Server(servidorHttp, {
    transports: ["websocket"],
    cors: {
      origin: origenPermitido,
      credentials: true,
    },
  });

  ioActivo = io;

  io.use((socket, next) => {
    const origin = socket.handshake.headers.origin;
    if (origin && origin.replace(/\/$/, "") !== origenPermitido) {
      next(new Error("ORIGEN_NO_PERMITIDO"));
      return;
    }

    const token = extraerCookie(
      socket.handshake.headers.cookie,
      NOMBRE_COOKIE_SESION
    );
    if (!token) {
      next(new Error("NO_AUTENTICADO"));
      return;
    }

    try {
      const payload = jwt.verify(token, obtenerClaveJwt());
      if (typeof payload !== "object" || typeof payload.sub !== "string") {
        next(new Error("SESION_INVALIDA"));
        return;
      }

      socket.data.usuarioId = payload.sub;
      socket.data.exp = typeof payload.exp === "number" ? payload.exp : null;
      next();
    } catch {
      next(new Error("SESION_INVALIDA"));
    }
  });

  io.on("connection", (socket) => {
    const usuarioId = socket.data.usuarioId as string;

    const verificarSesionVigente = (): boolean => {
      const exp = socket.data.exp as number | null;
      if (exp !== null && Date.now() / 1000 >= exp) {
        socket.disconnect(true);
        return false;
      }
      return true;
    };

    const salirDeSalasDeTablero = async () => {
      for (const sala of socket.rooms) {
        if (sala.startsWith(PREFIJO_SALA)) {
          await socket.leave(sala);
        }
      }
    };

    socket.on(
      "tablero:unirse",
      async (
        tableroId: unknown,
        responder?: (res: { ok: boolean; sala?: string; error?: string }) => void
      ) => {
        if (!verificarSesionVigente()) {
          responder?.({ ok: false, error: "Sesión vencida." });
          return;
        }

        if (typeof tableroId !== "string" || !tableroId.trim()) {
          responder?.({ ok: false, error: "Identificador de tablero inválido." });
          return;
        }

        const acceso = await verificarAccesoTablero(tableroId, usuarioId);
        if (!acceso.ok) {
          responder?.({ ok: false, error: acceso.error });
          return;
        }

        await salirDeSalasDeTablero();
        const sala = `${PREFIJO_SALA}${acceso.datos.tableroId}`;
        await socket.join(sala);
        responder?.({ ok: true, sala });
      }
    );

    socket.on("tablero:salir", async () => {
      await salirDeSalasDeTablero();
    });
  });

  return io;
}

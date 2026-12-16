import { prisma } from "../db/prisma.js";

export type ResultadoAutorizacion<T> =
  | { ok: true; datos: T }
  | { ok: false; codigo: 403 | 404; error: string };

export interface ContextoTablero {
  tableroId: string;
  esPropietario: boolean;
}

export interface ContextoColumna {
  columnaId: string;
  tableroId: string;
  esPropietario: boolean;
}

export interface ContextoTarjeta {
  tarjetaId: string;
  columnaId: string;
  tableroId: string;
  esPropietario: boolean;
}

export async function verificarAccesoTablero(
  tableroId: string,
  usuarioId: string
): Promise<ResultadoAutorizacion<ContextoTablero>> {
  const tablero = await prisma.tablero.findUnique({
    where: { id: tableroId },
    select: {
      id: true,
      propietarioId: true,
      miembros: {
        where: { usuarioId },
        select: { id: true },
      },
    },
  });

  if (!tablero) {
    return { ok: false, codigo: 404, error: "Tablero no encontrado." };
  }

  const esPropietario = tablero.propietarioId === usuarioId;
  const esMiembro = tablero.miembros.length > 0;

  if (!esPropietario && !esMiembro) {
    return {
      ok: false,
      codigo: 403,
      error: "No tienes permiso para acceder a este tablero.",
    };
  }

  return {
    ok: true,
    datos: {
      tableroId: tablero.id,
      esPropietario,
    },
  };
}

export async function verificarPropietarioTablero(
  tableroId: string,
  usuarioId: string
): Promise<ResultadoAutorizacion<ContextoTablero>> {
  const acceso = await verificarAccesoTablero(tableroId, usuarioId);
  if (!acceso.ok) {
    return acceso;
  }

  if (!acceso.datos.esPropietario) {
    return {
      ok: false,
      codigo: 403,
      error: "Solo el propietario del tablero puede realizar esta acción.",
    };
  }

  return acceso;
}

export async function verificarAccesoPorColumna(
  columnaId: string,
  usuarioId: string
): Promise<ResultadoAutorizacion<ContextoColumna>> {
  const columna = await prisma.columna.findUnique({
    where: { id: columnaId },
    select: {
      id: true,
      tableroId: true,
    },
  });

  if (!columna) {
    return { ok: false, codigo: 404, error: "Columna no encontrada." };
  }

  const acceso = await verificarAccesoTablero(columna.tableroId, usuarioId);
  if (!acceso.ok) {
    return acceso;
  }

  return {
    ok: true,
    datos: {
      columnaId: columna.id,
      tableroId: columna.tableroId,
      esPropietario: acceso.datos.esPropietario,
    },
  };
}

export async function verificarAccesoPorTarjeta(
  tarjetaId: string,
  usuarioId: string
): Promise<ResultadoAutorizacion<ContextoTarjeta>> {
  const tarjeta = await prisma.tarjeta.findUnique({
    where: { id: tarjetaId },
    select: {
      id: true,
      columnaId: true,
      columna: {
        select: { tableroId: true },
      },
    },
  });

  if (!tarjeta) {
    return { ok: false, codigo: 404, error: "Tarjeta no encontrada." };
  }

  const acceso = await verificarAccesoTablero(
    tarjeta.columna.tableroId,
    usuarioId
  );
  if (!acceso.ok) {
    return acceso;
  }

  return {
    ok: true,
    datos: {
      tarjetaId: tarjeta.id,
      columnaId: tarjeta.columnaId,
      tableroId: tarjeta.columna.tableroId,
      esPropietario: acceso.datos.esPropietario,
    },
  };
}

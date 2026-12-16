import { Prisma } from "@prisma/client";

export interface TableroBloqueado {
  id: string;
  propietarioId: string;
  revision: number;
}

export type ResultadoBloqueo =
  | { ok: true; tablero: TableroBloqueado }
  | {
      ok: false;
      codigo: 403 | 404 | 409;
      error: string;
      revisionActual?: number;
    };

export async function bloquearTableroParaEscritura(
  tx: Prisma.TransactionClient,
  tableroId: string,
  usuarioId: string,
  opciones: {
    soloPropietario?: boolean;
    revisionEsperada?: number;
  } = {}
): Promise<ResultadoBloqueo> {
  const filas = await tx.$queryRaw<TableroBloqueado[]>`
    SELECT "id", "propietarioId", "revision"
    FROM "Tablero"
    WHERE "id" = ${tableroId}
    FOR UPDATE
  `;

  const tablero = filas[0];
  if (!tablero) {
    return { ok: false, codigo: 404, error: "Tablero no encontrado." };
  }

  const esPropietario = tablero.propietarioId === usuarioId;
  let esMiembro = false;

  if (!esPropietario) {
    const membresia = await tx.miembro.findUnique({
      where: {
        tableroId_usuarioId: {
          tableroId: tablero.id,
          usuarioId,
        },
      },
      select: { id: true },
    });
    esMiembro = Boolean(membresia);
  }

  if (!esPropietario && !esMiembro) {
    return {
      ok: false,
      codigo: 403,
      error: "No tienes permiso para acceder a este tablero.",
    };
  }

  if (opciones.soloPropietario && !esPropietario) {
    return {
      ok: false,
      codigo: 403,
      error: "Solo el propietario del tablero puede realizar esta acción.",
    };
  }

  if (
    opciones.revisionEsperada !== undefined &&
    tablero.revision !== opciones.revisionEsperada
  ) {
    return {
      ok: false,
      codigo: 409,
      error:
        "El tablero cambió mientras realizabas el movimiento. Se cargará el orden actual.",
      revisionActual: tablero.revision,
    };
  }

  return { ok: true, tablero };
}

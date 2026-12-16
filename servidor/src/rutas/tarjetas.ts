import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import {
  verificarAccesoPorTarjeta,
} from "../autorizacion/permisosTablero.js";
import { bloquearTableroParaEscritura } from "../db/bloqueoTablero.js";
import { emitirTableroActualizado } from "../tiempoReal/sockets.js";

const esquemaEditarTarjeta = z
  .object({
    titulo: z
      .string()
      .trim()
      .min(1, "El título de la tarjeta no puede estar vacío.")
      .max(200, "El título de la tarjeta es demasiado largo.")
      .optional(),
    descripcion: z
      .string()
      .trim()
      .max(2000, "La descripción es demasiado larga.")
      .optional(),
  })
  .strict()
  .refine(
    (datos) =>
      datos.titulo !== undefined || datos.descripcion !== undefined,
    { message: "Debes enviar al menos título o descripción para actualizar." }
  );

const esquemaMoverTarjeta = z.object({
  columnaDestinoId: z
    .string({ required_error: "La columna destino es obligatoria." })
    .trim()
    .min(1, "La columna destino no puede estar vacía."),
  indiceDestino: z
    .number({ required_error: "El índice destino es obligatorio." })
    .int("El índice destino debe ser un número entero.")
    .min(0, "El índice destino no puede ser negativo."),
  revisionEsperada: z
    .number({ required_error: "La revisión esperada es obligatoria." })
    .int("La revisión esperada debe ser un número entero.")
    .min(1, "La revisión esperada debe ser mayor o igual a 1."),
});

export const tarjetasRouter = Router();

tarjetasRouter.get("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoPorTarjeta(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const tarjeta = await prisma.tarjeta.findUnique({
      where: { id: acceso.datos.tarjetaId },
      select: {
        id: true,
        columnaId: true,
        titulo: true,
        descripcion: true,
        posicion: true,
        creadoEn: true,
        actualizadoEn: true,
      },
    });

    res.status(200).json(tarjeta);
  } catch (error) {
    next(error);
  }
});

tarjetasRouter.patch("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaEditarTarjeta.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const acceso = await verificarAccesoPorTarjeta(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const datosActualizar: { titulo?: string; descripcion?: string } = {};
    if (validacion.data.titulo !== undefined) {
      datosActualizar.titulo = validacion.data.titulo;
    }
    if (validacion.data.descripcion !== undefined) {
      datosActualizar.descripcion = validacion.data.descripcion;
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        acceso.datos.tableroId,
        usuarioId
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      const tarjeta = await tx.tarjeta.update({
        where: { id: acceso.datos.tarjetaId },
        data: datosActualizar,
        select: {
          id: true,
          columnaId: true,
          titulo: true,
          descripcion: true,
          posicion: true,
          creadoEn: true,
          actualizadoEn: true,
        },
      });

      const tableroActualizado = await tx.tablero.update({
        where: { id: acceso.datos.tableroId },
        data: { revision: { increment: 1 } },
        select: { revision: true },
      });

      return {
        ok: true as const,
        datos: { ...tarjeta, revisionTablero: tableroActualizado.revision },
      };
    });

    if (!resultado.ok) {
      res.status(resultado.codigo).json({ error: resultado.error });
      return;
    }

    emitirTableroActualizado(
      acceso.datos.tableroId,
      resultado.datos.revisionTablero
    );
    res.status(200).json(resultado.datos);
  } catch (error) {
    next(error);
  }
});

tarjetasRouter.patch("/:id/mover", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaMoverTarjeta.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const { columnaDestinoId, indiceDestino, revisionEsperada } =
      validacion.data;

    const accesoInicial = await verificarAccesoPorTarjeta(
      req.params.id,
      usuarioId
    );
    if (!accesoInicial.ok) {
      res.status(accesoInicial.codigo).json({ error: accesoInicial.error });
      return;
    }

    const tableroId = accesoInicial.datos.tableroId;
    const tarjetaId = accesoInicial.datos.tarjetaId;

    const resultado = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        tableroId,
        usuarioId,
        { revisionEsperada }
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      const tarjetaActual = await tx.tarjeta.findUnique({
        where: { id: tarjetaId },
        select: {
          id: true,
          columnaId: true,
          columna: { select: { tableroId: true } },
        },
      });

      if (!tarjetaActual || tarjetaActual.columna.tableroId !== tableroId) {
        return {
          ok: false as const,
          codigo: 404 as const,
          error: "Tarjeta no encontrada.",
        };
      }

      const columnaDestino = await tx.columna.findUnique({
        where: { id: columnaDestinoId },
        select: { id: true, tableroId: true },
      });

      if (!columnaDestino) {
        return {
          ok: false as const,
          codigo: 404 as const,
          error: "Columna destino no encontrada.",
        };
      }

      if (columnaDestino.tableroId !== tableroId) {
        return {
          ok: false as const,
          codigo: 400 as const,
          error: "La columna destino debe pertenecer al mismo tablero.",
        };
      }

      const columnaOrigenId = tarjetaActual.columnaId;

      if (columnaOrigenId === columnaDestinoId) {
        const tarjetasColumna = await tx.tarjeta.findMany({
          where: { columnaId: columnaOrigenId },
          orderBy: { posicion: "asc" },
          select: { id: true },
        });

        const restantes = tarjetasColumna.filter((t) => t.id !== tarjetaId);

        if (indiceDestino > restantes.length) {
          return {
            ok: false as const,
            codigo: 400 as const,
            error: `El índice destino debe estar entre 0 y ${restantes.length}.`,
          };
        }

        const nuevoOrden = [...restantes];
        nuevoOrden.splice(indiceDestino, 0, { id: tarjetaId });

        for (let i = 0; i < nuevoOrden.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: nuevoOrden[i].id },
            data: { posicion: -(i + 1) },
          });
        }

        for (let i = 0; i < nuevoOrden.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: nuevoOrden[i].id },
            data: { posicion: i },
          });
        }
      } else {
        const tarjetasOrigen = await tx.tarjeta.findMany({
          where: { columnaId: columnaOrigenId },
          orderBy: { posicion: "asc" },
          select: { id: true },
        });

        const tarjetasDestino = await tx.tarjeta.findMany({
          where: { columnaId: columnaDestinoId },
          orderBy: { posicion: "asc" },
          select: { id: true },
        });

        if (indiceDestino > tarjetasDestino.length) {
          return {
            ok: false as const,
            codigo: 400 as const,
            error: `El índice destino debe estar entre 0 y ${tarjetasDestino.length}.`,
          };
        }

        const origenRestantes = tarjetasOrigen.filter(
          (t) => t.id !== tarjetaId
        );
        const destinoNuevoOrden = [...tarjetasDestino];
        destinoNuevoOrden.splice(indiceDestino, 0, { id: tarjetaId });

        for (let i = 0; i < origenRestantes.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: origenRestantes[i].id },
            data: { posicion: -(i + 1) },
          });
        }

        for (let i = 0; i < tarjetasDestino.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: tarjetasDestino[i].id },
            data: { posicion: -(i + 1) },
          });
        }

        await tx.tarjeta.update({
          where: { id: tarjetaId },
          data: {
            columnaId: columnaDestinoId,
            posicion: -(tarjetasDestino.length + 1),
          },
        });

        for (let i = 0; i < origenRestantes.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: origenRestantes[i].id },
            data: { posicion: i },
          });
        }

        for (let i = 0; i < destinoNuevoOrden.length; i += 1) {
          await tx.tarjeta.update({
            where: { id: destinoNuevoOrden[i].id },
            data: { posicion: i },
          });
        }
      }

      const tableroActualizado = await tx.tablero.update({
        where: { id: tableroId },
        data: { revision: { increment: 1 } },
        select: {
          id: true,
          nombre: true,
          propietarioId: true,
          revision: true,
          creadoEn: true,
          actualizadoEn: true,
          columnas: {
            orderBy: { posicion: "asc" },
            select: {
              id: true,
              nombre: true,
              posicion: true,
              tarjetas: {
                orderBy: { posicion: "asc" },
                select: {
                  id: true,
                  titulo: true,
                  descripcion: true,
                  posicion: true,
                },
              },
            },
          },
        },
      });

      return { ok: true as const, tablero: tableroActualizado };
    });

    if (!resultado.ok) {
      res.status(resultado.codigo).json({
        error: resultado.error,
        ...("revisionActual" in resultado && resultado.revisionActual !== undefined
          ? { revisionActual: resultado.revisionActual }
          : {}),
      });
      return;
    }

    emitirTableroActualizado(
      resultado.tablero.id,
      resultado.tablero.revision
    );
    res.status(200).json(resultado.tablero);
  } catch (error) {
    next(error);
  }
});

tarjetasRouter.delete("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoPorTarjeta(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        acceso.datos.tableroId,
        usuarioId
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      await tx.tarjeta.delete({
        where: { id: acceso.datos.tarjetaId },
      });

      const restantes = await tx.tarjeta.findMany({
        where: { columnaId: acceso.datos.columnaId },
        orderBy: { posicion: "asc" },
        select: { id: true, posicion: true },
      });

      for (let indice = 0; indice < restantes.length; indice += 1) {
        if (restantes[indice].posicion !== indice) {
          await tx.tarjeta.update({
            where: { id: restantes[indice].id },
            data: { posicion: indice },
          });
        }
      }

      const tableroActualizado = await tx.tablero.update({
        where: { id: acceso.datos.tableroId },
        data: { revision: { increment: 1 } },
        select: { revision: true },
      });

      return { ok: true as const, revision: tableroActualizado.revision };
    });

    if (!resultado.ok) {
      res.status(resultado.codigo).json({ error: resultado.error });
      return;
    }

    emitirTableroActualizado(acceso.datos.tableroId, resultado.revision);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

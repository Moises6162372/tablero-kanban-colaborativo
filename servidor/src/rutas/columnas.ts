import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import { verificarAccesoPorColumna } from "../autorizacion/permisosTablero.js";
import { bloquearTableroParaEscritura } from "../db/bloqueoTablero.js";
import { emitirTableroActualizado } from "../tiempoReal/sockets.js";

const esquemaNombreColumna = z.object({
  nombre: z
    .string({ required_error: "El nombre de la columna es obligatorio." })
    .trim()
    .min(1, "El nombre de la columna no puede estar vacío.")
    .max(120, "El nombre de la columna es demasiado largo."),
});

const esquemaCrearTarjeta = z.object({
  titulo: z
    .string({ required_error: "El título de la tarjeta es obligatorio." })
    .trim()
    .min(1, "El título de la tarjeta no puede estar vacío.")
    .max(200, "El título de la tarjeta es demasiado largo."),
  descripcion: z
    .string()
    .trim()
    .max(2000, "La descripción es demasiado larga.")
    .optional()
    .default(""),
});

export const columnasRouter = Router();

columnasRouter.patch("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaNombreColumna.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const acceso = await verificarAccesoPorColumna(req.params.id, usuarioId);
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

      const columna = await tx.columna.update({
        where: { id: acceso.datos.columnaId },
        data: { nombre: validacion.data.nombre },
        select: {
          id: true,
          tableroId: true,
          nombre: true,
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
        datos: { ...columna, revisionTablero: tableroActualizado.revision },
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

columnasRouter.delete("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoPorColumna(req.params.id, usuarioId);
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

      const cantidadTarjetas = await tx.tarjeta.count({
        where: { columnaId: acceso.datos.columnaId },
      });

      if (cantidadTarjetas > 0) {
        return {
          ok: false as const,
          codigo: 409 as const,
          error:
            "No se puede eliminar una columna con tarjetas. Muévelas o elimínalas primero.",
        };
      }

      await tx.columna.delete({
        where: { id: acceso.datos.columnaId },
      });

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

columnasRouter.get("/:id/tarjetas", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoPorColumna(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const tarjetas = await prisma.tarjeta.findMany({
      where: { columnaId: acceso.datos.columnaId },
      orderBy: { posicion: "asc" },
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

    res.status(200).json(tarjetas);
  } catch (error) {
    next(error);
  }
});

columnasRouter.post("/:id/tarjetas", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaCrearTarjeta.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const acceso = await verificarAccesoPorColumna(req.params.id, usuarioId);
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

      const ultimaTarjeta = await tx.tarjeta.findFirst({
        where: { columnaId: acceso.datos.columnaId },
        orderBy: { posicion: "desc" },
        select: { posicion: true },
      });

      const siguientePosicion = ultimaTarjeta ? ultimaTarjeta.posicion + 1 : 0;

      const tarjeta = await tx.tarjeta.create({
        data: {
          columnaId: acceso.datos.columnaId,
          titulo: validacion.data.titulo,
          descripcion: validacion.data.descripcion,
          posicion: siguientePosicion,
        },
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
    res.status(201).json(resultado.datos);
  } catch (error) {
    next(error);
  }
});

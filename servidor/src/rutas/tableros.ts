import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import {
  verificarAccesoTablero,
  verificarPropietarioTablero,
} from "../autorizacion/permisosTablero.js";
import { bloquearTableroParaEscritura } from "../db/bloqueoTablero.js";
import {
  emitirTableroActualizado,
  emitirTableroEliminado,
} from "../tiempoReal/sockets.js";

const esquemaNombreTablero = z.object({
  nombre: z
    .string({ required_error: "El nombre del tablero es obligatorio." })
    .trim()
    .min(1, "El nombre del tablero no puede estar vacío.")
    .max(120, "El nombre del tablero es demasiado largo."),
});

const esquemaNombreColumna = z.object({
  nombre: z
    .string({ required_error: "El nombre de la columna es obligatorio." })
    .trim()
    .min(1, "El nombre de la columna no puede estar vacío.")
    .max(120, "El nombre de la columna es demasiado largo."),
});

const esquemaInvitarMiembro = z.object({
  correo: z
    .string({ required_error: "El correo electrónico es obligatorio." })
    .trim()
    .toLowerCase()
    .email("El correo electrónico no es válido."),
});

export const tablerosRouter = Router();

tablerosRouter.get("/", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;

    const tableros = await prisma.tablero.findMany({
      where: {
        OR: [
          { propietarioId: usuarioId },
          { miembros: { some: { usuarioId } } },
        ],
      },
      orderBy: { creadoEn: "asc" },
      select: {
        id: true,
        nombre: true,
        propietarioId: true,
        revision: true,
        creadoEn: true,
        actualizadoEn: true,
      },
    });

    res.status(200).json(tableros);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.post("/", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;

    const validacion = esquemaNombreTablero.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const tablero = await prisma.tablero.create({
      data: {
        nombre: validacion.data.nombre,
        propietarioId: usuarioId,
      },
      select: {
        id: true,
        nombre: true,
        propietarioId: true,
        revision: true,
        creadoEn: true,
        actualizadoEn: true,
      },
    });

    res.status(201).json(tablero);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.get("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoTablero(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const tablero = await prisma.tablero.findUnique({
      where: { id: acceso.datos.tableroId },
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

    res.status(200).json(tablero);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.patch("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaNombreTablero.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const permiso = await verificarPropietarioTablero(req.params.id, usuarioId);
    if (!permiso.ok) {
      res.status(permiso.codigo).json({ error: permiso.error });
      return;
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        permiso.datos.tableroId,
        usuarioId,
        { soloPropietario: true }
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      const actualizado = await tx.tablero.update({
        where: { id: permiso.datos.tableroId },
        data: {
          nombre: validacion.data.nombre,
          revision: { increment: 1 },
        },
        select: {
          id: true,
          nombre: true,
          propietarioId: true,
          revision: true,
          creadoEn: true,
          actualizadoEn: true,
        },
      });

      return { ok: true as const, datos: actualizado };
    });

    if (!resultado.ok) {
      res.status(resultado.codigo).json({ error: resultado.error });
      return;
    }

    emitirTableroActualizado(resultado.datos.id, resultado.datos.revision);
    res.status(200).json(resultado.datos);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.delete("/:id", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const permiso = await verificarPropietarioTablero(req.params.id, usuarioId);
    if (!permiso.ok) {
      res.status(permiso.codigo).json({ error: permiso.error });
      return;
    }

    const resultado = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        permiso.datos.tableroId,
        usuarioId,
        { soloPropietario: true }
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      await tx.tarjeta.deleteMany({
        where: { columna: { tableroId: permiso.datos.tableroId } },
      });
      await tx.columna.deleteMany({
        where: { tableroId: permiso.datos.tableroId },
      });
      await tx.miembro.deleteMany({
        where: { tableroId: permiso.datos.tableroId },
      });
      await tx.tablero.delete({
        where: { id: permiso.datos.tableroId },
      });

      return { ok: true as const };
    });

    if (!resultado.ok) {
      res.status(resultado.codigo).json({ error: resultado.error });
      return;
    }

    emitirTableroEliminado(permiso.datos.tableroId);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

tablerosRouter.get("/:id/columnas", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const acceso = await verificarAccesoTablero(req.params.id, usuarioId);
    if (!acceso.ok) {
      res.status(acceso.codigo).json({ error: acceso.error });
      return;
    }

    const columnas = await prisma.columna.findMany({
      where: { tableroId: acceso.datos.tableroId },
      orderBy: { posicion: "asc" },
      select: {
        id: true,
        tableroId: true,
        nombre: true,
        posicion: true,
        creadoEn: true,
        actualizadoEn: true,
      },
    });

    res.status(200).json(columnas);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.post("/:id/columnas", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaNombreColumna.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const acceso = await verificarAccesoTablero(req.params.id, usuarioId);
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

      const ultimaColumna = await tx.columna.findFirst({
        where: { tableroId: acceso.datos.tableroId },
        orderBy: { posicion: "desc" },
        select: { posicion: true },
      });

      const siguientePosicion = ultimaColumna ? ultimaColumna.posicion + 1 : 0;

      const columna = await tx.columna.create({
        data: {
          tableroId: acceso.datos.tableroId,
          nombre: validacion.data.nombre,
          posicion: siguientePosicion,
        },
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
    res.status(201).json(resultado.datos);
  } catch (error) {
    next(error);
  }
});

tablerosRouter.post("/:id/miembros", async (req, res, next) => {
  try {
    const usuarioId = req.usuarioId!;
    const validacion = esquemaInvitarMiembro.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const permiso = await verificarPropietarioTablero(req.params.id, usuarioId);
    if (!permiso.ok) {
      res.status(permiso.codigo).json({ error: permiso.error });
      return;
    }

    const usuarioInvitado = await prisma.usuario.findUnique({
      where: { correo: validacion.data.correo },
      select: { id: true, nombre: true, correo: true },
    });

    if (!usuarioInvitado) {
      res.status(404).json({
        error: "No existe ninguna cuenta registrada con ese correo.",
      });
      return;
    }

    if (usuarioInvitado.id === usuarioId) {
      res.status(400).json({
        error:
          "El propietario ya tiene acceso al tablero y no puede agregarse como invitado.",
      });
      return;
    }

    const miembro = await prisma.$transaction(async (tx) => {
      const bloqueo = await bloquearTableroParaEscritura(
        tx,
        permiso.datos.tableroId,
        usuarioId,
        { soloPropietario: true }
      );
      if (!bloqueo.ok) {
        return bloqueo;
      }

      const creado = await tx.miembro.create({
        data: {
          tableroId: permiso.datos.tableroId,
          usuarioId: usuarioInvitado.id,
        },
        select: {
          id: true,
          tableroId: true,
          usuarioId: true,
          creadoEn: true,
          usuario: {
            select: {
              id: true,
              nombre: true,
              correo: true,
            },
          },
        },
      });

      const tableroActualizado = await tx.tablero.update({
        where: { id: permiso.datos.tableroId },
        data: { revision: { increment: 1 } },
        select: { revision: true },
      });

      return {
        ok: true as const,
        creado,
        revision: tableroActualizado.revision,
      };
    });

    if (!miembro.ok) {
      res.status(miembro.codigo).json({ error: miembro.error });
      return;
    }

    emitirTableroActualizado(permiso.datos.tableroId, miembro.revision);
    res.status(201).json(miembro.creado);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        error: "Ese usuario ya es miembro del tablero.",
      });
      return;
    }

    next(error);
  }
});

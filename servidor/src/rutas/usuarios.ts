import { Router } from "express";
import argon2 from "argon2";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import { requerirAutenticacion } from "../middlewares/autenticacion.js";

const esquemaRegistroUsuario = z.object({
  nombre: z
    .string({ required_error: "El nombre es obligatorio." })
    .trim()
    .min(1, "El nombre no puede estar vacío.")
    .max(100, "El nombre es demasiado largo."),
  correo: z
    .string({ required_error: "El correo electrónico es obligatorio." })
    .trim()
    .toLowerCase()
    .email("El correo electrónico no es válido.")
    .max(254, "El correo electrónico es demasiado largo."),
  contrasena: z
    .string({ required_error: "La contraseña es obligatoria." })
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(128, "La contraseña es demasiado larga."),
});

export const usuariosRouter = Router();

usuariosRouter.get("/me", requerirAutenticacion, async (req, res, next) => {
  try {
    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuarioId },
      select: {
        id: true,
        nombre: true,
        correo: true,
        creadoEn: true,
      },
    });

    if (!usuario) {
      res.status(401).json({ error: "Sesión inválida o vencida." });
      return;
    }

    res.status(200).json(usuario);
  } catch (error) {
    next(error);
  }
});

usuariosRouter.post("/", async (req, res, next) => {
  try {
    const validacion = esquemaRegistroUsuario.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const { nombre, correo, contrasena } = validacion.data;
    const hashContrasena = await argon2.hash(contrasena, {
      type: argon2.argon2id,
    });

    const usuario = await prisma.usuario.create({
      data: {
        nombre,
        correo,
        hashContrasena,
      },
      select: {
        id: true,
        nombre: true,
        correo: true,
        creadoEn: true,
      },
    });

    res.status(201).json(usuario);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        error: "Ya existe una cuenta registrada con ese correo.",
      });
      return;
    }

    next(error);
  }
});

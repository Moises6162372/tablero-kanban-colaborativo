import { Router } from "express";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../db/prisma.js";

export const NOMBRE_COOKIE_SESION = "kanban_sesion";
const DURACION_COOKIE_MS = 7 * 24 * 60 * 60 * 1000;

const esquemaAcceso = z.object({
  correo: z
    .string({ required_error: "El correo electrónico es obligatorio." })
    .trim()
    .toLowerCase()
    .email("El correo electrónico no es válido."),
  contrasena: z
    .string({ required_error: "La contraseña es obligatoria." })
    .min(1, "La contraseña es obligatoria."),
});

function obtenerOpcionesCookie() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

function obtenerClaveJwt(): string {
  const clave = process.env.JWT_SECRET;
  if (!clave || clave.trim().length < 16) {
    throw new Error("Falta configurar JWT_SECRET en las variables de entorno.");
  }
  return clave;
}

export const sesionRouter = Router();

sesionRouter.post("/", async (req, res, next) => {
  try {
    const validacion = esquemaAcceso.safeParse(req.body);
    if (!validacion.success) {
      res.status(400).json({
        error: validacion.error.issues[0]?.message ?? "Datos inválidos.",
      });
      return;
    }

    const { correo, contrasena } = validacion.data;
    const usuario = await prisma.usuario.findUnique({
      where: { correo },
      select: {
        id: true,
        nombre: true,
        correo: true,
        hashContrasena: true,
      },
    });

    if (!usuario) {
      res.status(401).json({ error: "Credenciales inválidas." });
      return;
    }

    let contrasenaValida = false;
    try {
      contrasenaValida = await argon2.verify(
        usuario.hashContrasena,
        contrasena
      );
    } catch {
      contrasenaValida = false;
    }

    if (!contrasenaValida) {
      res.status(401).json({ error: "Credenciales inválidas." });
      return;
    }

    const token = jwt.sign({ sub: usuario.id }, obtenerClaveJwt(), {
      expiresIn: "7d",
    });

    res.cookie(NOMBRE_COOKIE_SESION, token, {
      ...obtenerOpcionesCookie(),
      maxAge: DURACION_COOKIE_MS,
    });

    res.status(200).json({
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
    });
  } catch (error) {
    next(error);
  }
});

sesionRouter.delete("/", (_req, res) => {
  res.clearCookie(NOMBRE_COOKIE_SESION, obtenerOpcionesCookie());
  res.status(204).send();
});

import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { NOMBRE_COOKIE_SESION } from "../rutas/sesion.js";

declare global {
  namespace Express {
    interface Request {
      usuarioId?: string;
    }
  }
}

function obtenerClaveJwt(): string {
  const clave = process.env.JWT_SECRET;
  if (!clave || clave.trim().length < 16) {
    throw new Error("Falta configurar JWT_SECRET en las variables de entorno.");
  }
  return clave;
}

export function requerirAutenticacion(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const token = req.cookies?.[NOMBRE_COOKIE_SESION];

  if (typeof token !== "string" || !token) {
    res.status(401).json({ error: "No autenticado." });
    return;
  }

  try {
    const payload = jwt.verify(token, obtenerClaveJwt());
    if (typeof payload !== "object" || typeof payload.sub !== "string") {
      res.status(401).json({ error: "Sesión inválida o vencida." });
      return;
    }

    req.usuarioId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: "Sesión inválida o vencida." });
  }
}

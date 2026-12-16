import { NextFunction, Request, Response } from "express";

const METODOS_ESCRITURA = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function verificarOrigenEscritura(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!METODOS_ESCRITURA.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const origenPermitido = (
    process.env.ORIGEN_CLIENTE || "http://localhost:5173"
  ).replace(/\/$/, "");

  const origin = req.headers.origin;
  if (origin) {
    if (origin.replace(/\/$/, "") !== origenPermitido) {
      res.status(403).json({ error: "Origen no permitido." });
      return;
    }
    next();
    return;
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      const origenReferer = new URL(referer).origin;
      if (origenReferer !== origenPermitido) {
        res.status(403).json({ error: "Origen no permitido." });
        return;
      }
    } catch {
      res.status(403).json({ error: "Origen no permitido." });
      return;
    }
  }

  next();
}

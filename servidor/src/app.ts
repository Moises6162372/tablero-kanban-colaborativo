import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { NextFunction, Request, Response } from "express";
import cookieParser from "cookie-parser";
import { tablerosRouter } from "./rutas/tableros.js";
import { columnasRouter } from "./rutas/columnas.js";
import { tarjetasRouter } from "./rutas/tarjetas.js";
import { usuariosRouter } from "./rutas/usuarios.js";
import { sesionRouter } from "./rutas/sesion.js";
import { requerirAutenticacion } from "./middlewares/autenticacion.js";
import { verificarOrigenEscritura } from "./middlewares/verificarOrigen.js";

const directorioActual = path.dirname(fileURLToPath(import.meta.url));
const rutaDistCliente = path.resolve(directorioActual, "../../..", "cliente", "dist");

export function crearApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(cookieParser());
  app.use(verificarOrigenEscritura);

  app.get("/api/salud", (_req, res) => {
    res.status(200).json({ estado: "ok" });
  });

  app.use("/api/usuarios", usuariosRouter);
  app.use("/api/sesion", sesionRouter);
  app.use("/api/tableros", requerirAutenticacion, tablerosRouter);
  app.use("/api/columnas", requerirAutenticacion, columnasRouter);
  app.use("/api/tarjetas", requerirAutenticacion, tarjetasRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta no encontrada" });
  });

  const rutaIndexCliente = path.join(rutaDistCliente, "index.html");
  if (fs.existsSync(rutaIndexCliente)) {
    app.use(express.static(rutaDistCliente));

    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/socket.io")) {
        next();
        return;
      }
      res.sendFile(rutaIndexCliente);
    });
  } else {
    app.use((_req, res) => {
      res.status(404).json({ error: "Ruta no encontrada" });
    });
  }

  app.use(
    (
      error: unknown,
      _req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      if (
        error instanceof SyntaxError &&
        "status" in error &&
        (error as { status?: number }).status === 400
      ) {
        res.status(400).json({ error: "JSON inválido en el cuerpo." });
        return;
      }

      console.error(
        "Error inesperado:",
        error instanceof Error ? error.message : "Error desconocido"
      );
      res.status(500).json({ error: "Error interno del servidor." });
    }
  );

  return app;
}

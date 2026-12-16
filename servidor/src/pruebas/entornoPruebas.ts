import { prisma } from "../db/prisma.js";

export function asegurarBaseDePruebas(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error(
      `Abortado: NODE_ENV debe ser "test" para limpiar la base (actual: "${process.env.NODE_ENV ?? ""}").`
    );
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Abortado: falta DATABASE_URL en el entorno de pruebas.");
  }

  let nombreBase = "";
  try {
    nombreBase = new URL(url).pathname.replace(/^\//, "");
  } catch {
    throw new Error("Abortado: DATABASE_URL no es una URL válida.");
  }

  if (!nombreBase.toLowerCase().includes("test")) {
    throw new Error(
      `Abortado: la base "${nombreBase}" no parece ser una base exclusiva de pruebas (debe incluir "test" en su nombre).`
    );
  }
}

export async function limpiarBaseDePruebas(): Promise<void> {
  asegurarBaseDePruebas();

  await prisma.$transaction([
    prisma.tarjeta.deleteMany(),
    prisma.columna.deleteMany(),
    prisma.miembro.deleteMany(),
    prisma.tablero.deleteMany(),
    prisma.usuario.deleteMany(),
  ]);
}

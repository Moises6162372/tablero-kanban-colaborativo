import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const dueno = await prisma.usuario.upsert({
    where: { correo: "eurus@ejemplo.com" },
    update: {},
    create: {
      id: "usuario-dueno-1",
      correo: "eurus@ejemplo.com",
      nombre: "Eurus",
      hashContrasena: "hash_de_prueba_dueno_no_usar_en_produccion",
    },
  });

  const invitado = await prisma.usuario.upsert({
    where: { correo: "invitado@ejemplo.com" },
    update: {},
    create: {
      id: "usuario-invitado-1",
      correo: "invitado@ejemplo.com",
      nombre: "Invitado",
      hashContrasena: "hash_de_prueba_invitado_no_usar_en_produccion",
    },
  });

  const tablero = await prisma.tablero.upsert({
    where: { id: "tablero-principal-1" },
    update: {},
    create: {
      id: "tablero-principal-1",
      nombre: "Tablero Kanban",
      propietarioId: dueno.id,
      revision: 1,
    },
  });

  await prisma.miembro.upsert({
    where: {
      tableroId_usuarioId: {
        tableroId: tablero.id,
        usuarioId: invitado.id,
      },
    },
    update: {},
    create: {
      tableroId: tablero.id,
      usuarioId: invitado.id,
    },
  });

  const columnaPendiente = await prisma.columna.upsert({
    where: { id: "columna-pendiente-1" },
    update: {},
    create: {
      id: "columna-pendiente-1",
      tableroId: tablero.id,
      nombre: "Pendiente",
      posicion: 0,
    },
  });

  const columnaEnProceso = await prisma.columna.upsert({
    where: { id: "columna-en-proceso-1" },
    update: {},
    create: {
      id: "columna-en-proceso-1",
      tableroId: tablero.id,
      nombre: "En proceso",
      posicion: 1,
    },
  });

  await prisma.tarjeta.upsert({
    where: { id: "tarjeta-seed-1" },
    update: {},
    create: {
      id: "tarjeta-seed-1",
      columnaId: columnaPendiente.id,
      titulo: "Conseguir una PC moderna y ultra potente",
      descripcion: "Para jugar GTA 6 cuando salga para PC",
      posicion: 0,
    },
  });

  await prisma.tarjeta.upsert({
    where: { id: "tarjeta-seed-2" },
    update: {},
    create: {
      id: "tarjeta-seed-2",
      columnaId: columnaPendiente.id,
      titulo: "Configurar base de datos PostgreSQL",
      descripcion: "Aplicar la migración inicial y validar relaciones.",
      posicion: 1,
    },
  });

  await prisma.tarjeta.upsert({
    where: { id: "tarjeta-seed-3" },
    update: {},
    create: {
      id: "tarjeta-seed-3",
      columnaId: columnaEnProceso.id,
      titulo: "Trabajo de Eurus (yo)",
      descripcion: "Hacer un portafolio.",
      posicion: 0,
    },
  });

  console.log("Datos de prueba insertados correctamente.");
}

main()
  .catch((error) => {
    console.error("Error al ejecutar seed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { crearApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { NOMBRE_COOKIE_SESION } from "../rutas/sesion.js";
import { limpiarBaseDePruebas } from "./entornoPruebas.js";

const app = crearApp();

function extraerCookie(setCookie: string[] | string | undefined): string {
  const lista = Array.isArray(setCookie)
    ? setCookie
    : setCookie
    ? [setCookie]
    : [];
  return lista.find((c) => c.startsWith(`${NOMBRE_COOKIE_SESION}=`)) ?? "";
}

async function crearUsuarioConSesion(correo: string, nombre = "Usuario") {
  await request(app).post("/api/usuarios").send({
    nombre,
    correo,
    contrasena: "Password123",
  });

  const login = await request(app).post("/api/sesion").send({
    correo,
    contrasena: "Password123",
  });

  return {
    usuario: login.body as { id: string; nombre: string; correo: string },
    cookie: extraerCookie(login.headers["set-cookie"]),
  };
}

describe("30.2 · Pruebas de las rutas principales", () => {
  beforeEach(async () => {
    await limpiarBaseDePruebas();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("crea, consulta, renombra y elimina tableros, validando nombre vacío", async () => {
    const { cookie } = await crearUsuarioConSesion("a@test.com", "A");

    const invalido = await request(app)
      .post("/api/tableros")
      .set("Cookie", [cookie])
      .send({ nombre: "   " });
    expect(invalido.status).toBe(400);

    const creado = await request(app)
      .post("/api/tableros")
      .set("Cookie", [cookie])
      .send({ nombre: "Mi Tablero" });
    expect(creado.status).toBe(201);
    const tableroId = creado.body.id as string;

    const lista = await request(app)
      .get("/api/tableros")
      .set("Cookie", [cookie]);
    expect(lista.status).toBe(200);
    expect(lista.body).toHaveLength(1);
    expect(lista.body[0].id).toBe(tableroId);

    const renombrado = await request(app)
      .patch(`/api/tableros/${tableroId}`)
      .set("Cookie", [cookie])
      .send({ nombre: "Tablero Renombrado" });
    expect(renombrado.status).toBe(200);
    expect(renombrado.body.nombre).toBe("Tablero Renombrado");
    expect(renombrado.body.revision).toBe(2);

    const eliminado = await request(app)
      .delete(`/api/tableros/${tableroId}`)
      .set("Cookie", [cookie]);
    expect(eliminado.status).toBe(204);

    const consultaEliminado = await request(app)
      .get(`/api/tableros/${tableroId}`)
      .set("Cookie", [cookie]);
    expect(consultaEliminado.status).toBe(404);
  });

  it("gestiona columnas y tarjetas, impide borrar columna ocupada con 409 y conserva orden al editar/eliminar", async () => {
    const { cookie } = await crearUsuarioConSesion("a@test.com", "A");

    const tab = await request(app)
      .post("/api/tableros")
      .set("Cookie", [cookie])
      .send({ nombre: "Proyecto" });
    const tableroId = tab.body.id as string;

    const c1 = await request(app)
      .post(`/api/tableros/${tableroId}/columnas`)
      .set("Cookie", [cookie])
      .send({ nombre: "Por hacer" });
    const c2 = await request(app)
      .post(`/api/tableros/${tableroId}/columnas`)
      .set("Cookie", [cookie])
      .send({ nombre: "Vacía" });

    expect(c1.status).toBe(201);
    expect(c1.body.posicion).toBe(0);
    expect(c2.status).toBe(201);
    expect(c2.body.posicion).toBe(1);

    const c1Ren = await request(app)
      .patch(`/api/columnas/${c1.body.id}`)
      .set("Cookie", [cookie])
      .send({ nombre: "Pendiente" });
    expect(c1Ren.status).toBe(200);
    expect(c1Ren.body.nombre).toBe("Pendiente");

    const t1 = await request(app)
      .post(`/api/columnas/${c1.body.id}/tarjetas`)
      .set("Cookie", [cookie])
      .send({ titulo: "T1", descripcion: "D1" });
    const t2 = await request(app)
      .post(`/api/columnas/${c1.body.id}/tarjetas`)
      .set("Cookie", [cookie])
      .send({ titulo: "T2", descripcion: "D2" });
    expect(t1.status).toBe(201);
    expect(t2.status).toBe(201);

    // Editar título no altera la posición
    const t1Edit = await request(app)
      .patch(`/api/tarjetas/${t1.body.id}`)
      .set("Cookie", [cookie])
      .send({ titulo: "T1 Editada" });
    expect(t1Edit.status).toBe(200);
    expect(t1Edit.body.posicion).toBe(0);

    // Intentar borrar columna ocupada devuelve 409 y conserva tarjetas
    const borrarOcupada = await request(app)
      .delete(`/api/columnas/${c1.body.id}`)
      .set("Cookie", [cookie]);
    expect(borrarOcupada.status).toBe(409);

    const tarjetasC1 = await request(app)
      .get(`/api/columnas/${c1.body.id}/tarjetas`)
      .set("Cookie", [cookie]);
    expect(tarjetasC1.body.map((t: { titulo: string }) => t.titulo)).toEqual([
      "T1 Editada",
      "T2",
    ]);

    // Eliminar primera tarjeta recompacta posiciones
    const borrarT1 = await request(app)
      .delete(`/api/tarjetas/${t1.body.id}`)
      .set("Cookie", [cookie]);
    expect(borrarT1.status).toBe(204);

    const tarjetasTrasBorrar = await request(app)
      .get(`/api/columnas/${c1.body.id}/tarjetas`)
      .set("Cookie", [cookie]);
    expect(tarjetasTrasBorrar.body).toHaveLength(1);
    expect(tarjetasTrasBorrar.body[0].id).toBe(t2.body.id);
    expect(tarjetasTrasBorrar.body[0].posicion).toBe(0);

    // Borrar columna vacía sí funciona
    const borrarVacia = await request(app)
      .delete(`/api/columnas/${c2.body.id}`)
      .set("Cookie", [cookie]);
    expect(borrarVacia.status).toBe(204);
  });

  it("mueve tarjetas dentro de la misma columna, entre columnas, a una vacía y rechaza destinos inválidos sin cambios parciales", async () => {
    const { cookie } = await crearUsuarioConSesion("a@test.com", "A");

    const tab1 = await request(app)
      .post("/api/tableros")
      .set("Cookie", [cookie])
      .send({ nombre: "Tablero 1" });
    const tab2 = await request(app)
      .post("/api/tableros")
      .set("Cookie", [cookie])
      .send({ nombre: "Tablero 2" });

    const colA = (
      await request(app)
        .post(`/api/tableros/${tab1.body.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col A" })
    ).body;
    const colB = (
      await request(app)
        .post(`/api/tableros/${tab1.body.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col B" })
    ).body;
    const colAjena = (
      await request(app)
        .post(`/api/tableros/${tab2.body.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col Ajena" })
    ).body;

    const tA = (
      await request(app)
        .post(`/api/columnas/${colA.id}/tarjetas`)
        .set("Cookie", [cookie])
        .send({ titulo: "A" })
    ).body;
    const tB = (
      await request(app)
        .post(`/api/columnas/${colA.id}/tarjetas`)
        .set("Cookie", [cookie])
        .send({ titulo: "B" })
    ).body;
    const tC = (
      await request(app)
        .post(`/api/columnas/${colA.id}/tarjetas`)
        .set("Cookie", [cookie])
        .send({ titulo: "C" })
    ).body;

    let detalle = (
      await request(app)
        .get(`/api/tableros/${tab1.body.id}`)
        .set("Cookie", [cookie])
    ).body;

    // 1. Movimiento interno: pasar C al principio (0)
    const movInterno = await request(app)
      .patch(`/api/tarjetas/${tC.id}/mover`)
      .set("Cookie", [cookie])
      .send({
        columnaDestinoId: colA.id,
        indiceDestino: 0,
        revisionEsperada: detalle.revision,
      });
    expect(movInterno.status).toBe(200);

    detalle = (
      await request(app)
        .get(`/api/tableros/${tab1.body.id}`)
        .set("Cookie", [cookie])
    ).body;
    expect(
      detalle.columnas[0].tarjetas.map((t: { titulo: string }) => t.titulo)
    ).toEqual(["C", "A", "B"]);

    // 2. Movimiento hacia columna vacía (B -> Col B)
    const movAVacia = await request(app)
      .patch(`/api/tarjetas/${tB.id}/mover`)
      .set("Cookie", [cookie])
      .send({
        columnaDestinoId: colB.id,
        indiceDestino: 0,
        revisionEsperada: detalle.revision,
      });
    expect(movAVacia.status).toBe(200);

    // 3. Devolver B entre C y A (indice 1 en Col A)
    const movEntre = await request(app)
      .patch(`/api/tarjetas/${tB.id}/mover`)
      .set("Cookie", [cookie])
      .send({
        columnaDestinoId: colA.id,
        indiceDestino: 1,
        revisionEsperada: movAVacia.body.revision,
      });
    expect(movEntre.status).toBe(200);

    detalle = (
      await request(app)
        .get(`/api/tableros/${tab1.body.id}`)
        .set("Cookie", [cookie])
    ).body;
    expect(
      detalle.columnas[0].tarjetas.map((t: { titulo: string }) => t.titulo)
    ).toEqual(["C", "B", "A"]);
    expect(detalle.columnas[1].tarjetas).toHaveLength(0);

    // 4. Destino inválido (otro tablero) -> 400 sin cambios parciales
    const revAntes = detalle.revision;
    const movInvalido = await request(app)
      .patch(`/api/tarjetas/${tA.id}/mover`)
      .set("Cookie", [cookie])
      .send({
        columnaDestinoId: colAjena.id,
        indiceDestino: 0,
        revisionEsperada: revAntes,
      });
    expect(movInvalido.status).toBe(400);

    const trasError = (
      await request(app)
        .get(`/api/tableros/${tab1.body.id}`)
        .set("Cookie", [cookie])
    ).body;
    expect(trasError.revision).toBe(revAntes);
    expect(
      trasError.columnas[0].tarjetas.map((t: { titulo: string }) => t.titulo)
    ).toEqual(["C", "B", "A"]);
  });

  it("resuelve dos movimientos concurrentes con la misma revisión con un 200, un 409 y sin duplicados", async () => {
    const { cookie } = await crearUsuarioConSesion("a@test.com", "A");

    const tab = (
      await request(app)
        .post("/api/tableros")
        .set("Cookie", [cookie])
        .send({ nombre: "Concurrente" })
    ).body;

    const col1 = (
      await request(app)
        .post(`/api/tableros/${tab.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col 1" })
    ).body;
    const col2 = (
      await request(app)
        .post(`/api/tableros/${tab.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col 2" })
    ).body;
    const col3 = (
      await request(app)
        .post(`/api/tableros/${tab.id}/columnas`)
        .set("Cookie", [cookie])
        .send({ nombre: "Col 3" })
    ).body;

    const tarjeta = (
      await request(app)
        .post(`/api/columnas/${col1.id}/tarjetas`)
        .set("Cookie", [cookie])
        .send({ titulo: "Disputada" })
    ).body;

    const antes = (
      await request(app)
        .get(`/api/tableros/${tab.id}`)
        .set("Cookie", [cookie])
    ).body;

    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/tarjetas/${tarjeta.id}/mover`)
        .set("Cookie", [cookie])
        .send({
          columnaDestinoId: col2.id,
          indiceDestino: 0,
          revisionEsperada: antes.revision,
        }),
      request(app)
        .patch(`/api/tarjetas/${tarjeta.id}/mover`)
        .set("Cookie", [cookie])
        .send({
          columnaDestinoId: col3.id,
          indiceDestino: 0,
          revisionEsperada: antes.revision,
        }),
    ]);

    const codigos = [r1.status, r2.status].sort((a, b) => a - b);
    expect(codigos).toEqual([200, 409]);

    const despues = (
      await request(app)
        .get(`/api/tableros/${tab.id}`)
        .set("Cookie", [cookie])
    ).body;

    const todasLasTarjetas = despues.columnas.flatMap(
      (c: { tarjetas: Array<{ id: string }> }) => c.tarjetas
    );
    expect(todasLasTarjetas).toHaveLength(1);
    expect(todasLasTarjetas[0].id).toBe(tarjeta.id);
    expect(despues.revision).toBe(antes.revision + 1);
  });
});

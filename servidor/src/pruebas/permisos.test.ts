import http from "node:http";
import { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { io as crearClienteSocket, Socket } from "socket.io-client";
import { crearApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { NOMBRE_COOKIE_SESION } from "../rutas/sesion.js";
import { configurarSockets } from "../tiempoReal/sockets.js";
import { limpiarBaseDePruebas } from "./entornoPruebas.js";

const app = crearApp();
let servidorHttp: http.Server;
let urlBase = "";

function extraerCookie(setCookie: string[] | string | undefined): string {
  const lista = Array.isArray(setCookie)
    ? setCookie
    : setCookie
    ? [setCookie]
    : [];
  const completa =
    lista.find((c) => c.startsWith(`${NOMBRE_COOKIE_SESION}=`)) ?? "";
  return completa.split(";")[0] ?? "";
}

async function crearUsuarioConSesion(correo: string, nombre: string) {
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

function conectarSocketConCookie(cookie?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = crearClienteSocket(urlBase, {
      transports: ["websocket"],
      extraHeaders: cookie ? { Cookie: cookie } : undefined,
      reconnection: false,
    });

    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", (err) => {
      socket.disconnect();
      reject(err);
    });
  });
}

describe("30.3 · Pruebas de permisos (HTTP y WebSocket)", () => {
  beforeAll(async () => {
    servidorHttp = http.createServer(app);
    configurarSockets(servidorHttp);
    await new Promise<void>((resolve) => {
      servidorHttp.listen(0, () => resolve());
    });
    const direccion = servidorHttp.address() as AddressInfo;
    urlBase = `http://127.0.0.1:${direccion.port}`;
  });

  beforeEach(async () => {
    await limpiarBaseDePruebas();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => servidorHttp.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("distingue 401 sin sesión de 403 autenticado sin permiso y no modifica la base ante rechazos", async () => {
    const a = await crearUsuarioConSesion("a@permisos.com", "A");
    const b = await crearUsuarioConSesion("b@permisos.com", "B");
    const c = await crearUsuarioConSesion("c@permisos.com", "C");

    // Sin cookie -> 401
    const sinSesion = await request(app).get("/api/tableros");
    expect(sinSesion.status).toBe(401);

    // A crea tablero, columna y tarjeta
    const tabA = (
      await request(app)
        .post("/api/tableros")
        .set("Cookie", [a.cookie])
        .send({ nombre: "Tablero de A" })
    ).body;
    const colA = (
      await request(app)
        .post(`/api/tableros/${tabA.id}/columnas`)
        .set("Cookie", [a.cookie])
        .send({ nombre: "Pendiente" })
    ).body;
    const tarA = (
      await request(app)
        .post(`/api/columnas/${colA.id}/tarjetas`)
        .set("Cookie", [a.cookie])
        .send({ titulo: "Original de A" })
    ).body;

    const antes = (
      await request(app)
        .get(`/api/tableros/${tabA.id}`)
        .set("Cookie", [a.cookie])
    ).body;

    // Antes de invitar: B y C no ven el tablero en su lista
    const listaB = await request(app)
      .get("/api/tableros")
      .set("Cookie", [b.cookie]);
    const listaC = await request(app)
      .get("/api/tableros")
      .set("Cookie", [c.cookie]);
    expect(listaB.body).toEqual([]);
    expect(listaC.body).toEqual([]);

    // B intenta leer, editar, mover y eliminar -> todos 403
    expect(
      (
        await request(app)
          .get(`/api/tableros/${tabA.id}`)
          .set("Cookie", [b.cookie])
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/tarjetas/${tarA.id}`)
          .set("Cookie", [b.cookie])
          .send({ titulo: "Intruso" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/tarjetas/${tarA.id}/mover`)
          .set("Cookie", [b.cookie])
          .send({
            columnaDestinoId: colA.id,
            indiceDestino: 0,
            revisionEsperada: antes.revision,
          })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/tableros/${tabA.id}`)
          .set("Cookie", [b.cookie])
      ).status
    ).toBe(403);

    // Nada cambió en la base
    const despuesRechazos = (
      await request(app)
        .get(`/api/tableros/${tabA.id}`)
        .set("Cookie", [a.cookie])
    ).body;
    expect(despuesRechazos.revision).toBe(antes.revision);
    expect(despuesRechazos.columnas[0].tarjetas[0].titulo).toBe(
      "Original de A"
    );

    // A invita a B
    const invitacion = await request(app)
      .post(`/api/tableros/${tabA.id}/miembros`)
      .set("Cookie", [a.cookie])
      .send({ correo: "b@permisos.com" });
    expect(invitacion.status).toBe(201);

    // B ahora ve el tablero, puede abrirlo y editar columnas/tarjetas
    const listaBDespues = await request(app)
      .get("/api/tableros")
      .set("Cookie", [b.cookie]);
    expect(listaBDespues.body).toHaveLength(1);
    expect(listaBDespues.body[0].id).toBe(tabA.id);

    const editPorB = await request(app)
      .patch(`/api/tarjetas/${tarA.id}`)
      .set("Cookie", [b.cookie])
      .send({ titulo: "Editada por B" });
    expect(editPorB.status).toBe(200);

    // B NO puede renombrar tablero, eliminar tablero ni invitar a C -> 403
    expect(
      (
        await request(app)
          .patch(`/api/tableros/${tabA.id}`)
          .set("Cookie", [b.cookie])
          .send({ nombre: "Robado" })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/tableros/${tabA.id}`)
          .set("Cookie", [b.cookie])
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/tableros/${tabA.id}/miembros`)
          .set("Cookie", [b.cookie])
          .send({ correo: "c@permisos.com" })
      ).status
    ).toBe(403);

    // B crea su propio tablero e intenta mover tarjeta de A hacia tablero de B -> 400
    const tabB = (
      await request(app)
        .post("/api/tableros")
        .set("Cookie", [b.cookie])
        .send({ nombre: "Propio de B" })
    ).body;
    const colB = (
      await request(app)
        .post(`/api/tableros/${tabB.id}/columnas`)
        .set("Cookie", [b.cookie])
        .send({ nombre: "Col B" })
    ).body;
    const revAntesMoverAjeno = (
      await request(app)
        .get(`/api/tableros/${tabA.id}`)
        .set("Cookie", [b.cookie])
    ).body.revision;

    const moverEntreTableros = await request(app)
      .patch(`/api/tarjetas/${tarA.id}/mover`)
      .set("Cookie", [b.cookie])
      .send({
        columnaDestinoId: colB.id,
        indiceDestino: 0,
        revisionEsperada: revAntesMoverAjeno,
      });
    expect(moverEntreTableros.status).toBe(400);

    // C sigue sin acceso a nada -> 403
    expect(
      (
        await request(app)
          .get(`/api/tableros/${tabA.id}`)
          .set("Cookie", [c.cookie])
      ).status
    ).toBe(403);
  });

  it("rechaza WebSocket sin sesión, impide que un tercero entre a la sala y no le envía eventos privados", async () => {
    const a = await crearUsuarioConSesion("a@ws.com", "A");
    const b = await crearUsuarioConSesion("b@ws.com", "B");
    const c = await crearUsuarioConSesion("c@ws.com", "C");

    const tabA = (
      await request(app)
        .post("/api/tableros")
        .set("Cookie", [a.cookie])
        .send({ nombre: "Sala Privada" })
    ).body;
    const colA = (
      await request(app)
        .post(`/api/tableros/${tabA.id}/columnas`)
        .set("Cookie", [a.cookie])
        .send({ nombre: "Col 1" })
    ).body;

    await request(app)
      .post(`/api/tableros/${tabA.id}/miembros`)
      .set("Cookie", [a.cookie])
      .send({ correo: "b@ws.com" });

    // 1. Conexión WebSocket sin cookie falla
    await expect(conectarSocketConCookie()).rejects.toThrow();

    // 2. B (invitado) y C (tercero) se conectan
    const socketB = await conectarSocketConCookie(b.cookie);
    const socketC = await conectarSocketConCookie(c.cookie);

    try {
      // B sí puede unirse a la sala de tabA
      const resB = await new Promise<{ ok: boolean; error?: string }>(
        (resolve) => {
          socketB.emit("tablero:unirse", tabA.id, resolve);
        }
      );
      expect(resB.ok).toBe(true);

      // C (sin permiso) es rechazado al intentar unirse
      const resC = await new Promise<{ ok: boolean; error?: string }>(
        (resolve) => {
          socketC.emit("tablero:unirse", tabA.id, resolve);
        }
      );
      expect(resC.ok).toBe(false);

      // 3. A crea una tarjeta: B recibe el evento y C NO recibe nada
      let eventosC = 0;
      socketC.on("tablero:actualizado", () => {
        eventosC += 1;
      });

      const promesaEventoB = new Promise<{
        tableroId: string;
        revision: number;
      }>((resolve) => {
        socketB.once("tablero:actualizado", resolve);
      });

      await request(app)
        .post(`/api/columnas/${colA.id}/tarjetas`)
        .set("Cookie", [a.cookie])
        .send({ titulo: "Privada en vivo" });

      const eventoB = await promesaEventoB;
      expect(eventoB.tableroId).toBe(tabA.id);
      expect(eventoB.revision).toBeGreaterThan(1);

      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(eventosC).toBe(0);
    } finally {
      socketB.disconnect();
      socketC.disconnect();
    }
  });
});

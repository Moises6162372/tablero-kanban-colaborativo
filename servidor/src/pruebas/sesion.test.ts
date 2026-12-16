import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { crearApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { NOMBRE_COOKIE_SESION } from "../rutas/sesion.js";
import { limpiarBaseDePruebas } from "./entornoPruebas.js";

const app = crearApp();

function extraerCookieHeader(setCookie: string[] | string | undefined): string {
  const lista = Array.isArray(setCookie)
    ? setCookie
    : setCookie
    ? [setCookie]
    : [];
  const encontrada = lista.find((c) => c.startsWith(`${NOMBRE_COOKIE_SESION}=`));
  return encontrada ?? "";
}

describe("30.1 · Pruebas de sesión y registro", () => {
  beforeEach(async () => {
    await limpiarBaseDePruebas();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("registra un usuario válido y devuelve solo datos públicos", async () => {
    const res = await request(app).post("/api/usuarios").send({
      nombre: "Eurus",
      correo: "Eurus@Prueba.COM",
      contrasena: "Password123",
    });

    expect(res.status).toBe(201);
    expect(res.body.nombre).toBe("Eurus");
    expect(res.body.correo).toBe("eurus@prueba.com");
    expect(res.body.id).toBeTruthy();
    expect(res.body.contrasena).toBeUndefined();
    expect(res.body.hashContrasena).toBeUndefined();
  });

  it("rechaza correo repetido incluso con mayúsculas con 409", async () => {
    await request(app).post("/api/usuarios").send({
      nombre: "Eurus",
      correo: "eurus@prueba.com",
      contrasena: "Password123",
    });

    const duplicado = await request(app).post("/api/usuarios").send({
      nombre: "Otro",
      correo: "EURUS@PRUEBA.COM",
      contrasena: "OtraPassword123",
    });

    expect(duplicado.status).toBe(409);
    expect(duplicado.body.error).toBeTruthy();
  });

  it("rechaza credenciales incorrectas con 401 y mensaje genérico sin cookie", async () => {
    await request(app).post("/api/usuarios").send({
      nombre: "Eurus",
      correo: "eurus@prueba.com",
      contrasena: "Password123",
    });

    const malaClave = await request(app).post("/api/sesion").send({
      correo: "eurus@prueba.com",
      contrasena: "Incorrecta999",
    });
    expect(malaClave.status).toBe(401);
    expect(malaClave.body.error).toBe("Credenciales inválidas.");
    expect(extraerCookieHeader(malaClave.headers["set-cookie"])).toBe("");

    const noExiste = await request(app).post("/api/sesion").send({
      correo: "noexiste@prueba.com",
      contrasena: "Password123",
    });
    expect(noExiste.status).toBe(401);
    expect(noExiste.body.error).toBe("Credenciales inválidas.");
    expect(extraerCookieHeader(noExiste.headers["set-cookie"])).toBe("");
  });

  it("inicia sesión con credenciales válidas, emite cookie HttpOnly/SameSite=Lax y permite /api/usuarios/me", async () => {
    await request(app).post("/api/usuarios").send({
      nombre: "Eurus",
      correo: "eurus@prueba.com",
      contrasena: "Password123",
    });

    const login = await request(app).post("/api/sesion").send({
      correo: "EURUS@PRUEBA.COM",
      contrasena: "Password123",
    });

    expect(login.status).toBe(200);
    expect(login.body.correo).toBe("eurus@prueba.com");
    expect(login.body.contrasena).toBeUndefined();
    expect(login.body.hashContrasena).toBeUndefined();

    const cookie = extraerCookieHeader(login.headers["set-cookie"]);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const me = await request(app)
      .get("/api/usuarios/me")
      .set("Cookie", [cookie]);

    expect(me.status).toBe(200);
    expect(me.body.id).toBe(login.body.id);
    expect(me.body.correo).toBe("eurus@prueba.com");
    expect(me.body.contrasena).toBeUndefined();
    expect(me.body.hashContrasena).toBeUndefined();
  });

  it("rechaza token alterado y token vencido con 401", async () => {
    const registro = await request(app).post("/api/usuarios").send({
      nombre: "Eurus",
      correo: "eurus@prueba.com",
      contrasena: "Password123",
    });

    const alterado = await request(app)
      .get("/api/usuarios/me")
      .set("Cookie", [`${NOMBRE_COOKIE_SESION}=token.falso.alterado`]);
    expect(alterado.status).toBe(401);

    const tokenVencido = jwt.sign(
      { sub: registro.body.id },
      process.env.JWT_SECRET!,
      { expiresIn: -10 }
    );

    const vencido = await request(app)
      .get("/api/usuarios/me")
      .set("Cookie", [`${NOMBRE_COOKIE_SESION}=${tokenVencido}`]);
    expect(vencido.status).toBe(401);
  });

  it("cierra sesión con 204 y elimina la cookie", async () => {
    const salida = await request(app).delete("/api/sesion");
    expect(salida.status).toBe(204);

    const cookieSalida = extraerCookieHeader(salida.headers["set-cookie"]);
    expect(cookieSalida).toContain(`${NOMBRE_COOKIE_SESION}=;`);
    expect(cookieSalida).toContain("Expires=Thu, 01 Jan 1970");
  });
});

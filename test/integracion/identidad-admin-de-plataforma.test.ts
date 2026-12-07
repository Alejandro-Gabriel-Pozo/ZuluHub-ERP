import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearTokensHmac } from "../../src/adaptadores/tokens/tokens-hmac";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import {
  crearCasosDeUsoDeIdentidad,
  type CasosDeUsoDeIdentidad,
} from "../../src/modulos/identidad/publico";
import type { Tokens } from "../../src/puertos/tokens";
import { usuarioDePrueba } from "../utilidades/usuarios";
import { MARCA_PRINCIPAL_DE_PRUEBA } from "../utilidades/marcas";
import { EMAIL_DE_ADMIN_DE_PRUEBA } from "./admins-de-prueba";
import { AHORA_DE_PRUEBA, crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { emailAlAzar } from "./fixtures-identidad";
import { crearApoyoDeTraspaso, type Escenario } from "./traspaso-apoyo";

/**
 * H1 contra una base real y con los roles limitados: un administrador de plataforma no queda con membresía en una empresa de un cliente por una
 * invitación de usuario. Cubre: el rechazo al invitar y al reenviar (sin escribir nada: ni invitación, ni trabajo de mail, ni auditoría), la defensa
 * en la aceptación (la transacción entera se deshace y la invitación sigue pendiente), el mismo resultado al repetirlo (idempotencia), dos pedidos a la
 * vez, el aislamiento entre empresas (otra empresa tampoco puede invitarlo) y que gerente y administrador siguen invitando a una persona común.
 */

const base = inject("baseDePruebas");
const LIMITE_EN_MS = 60_000;
const ahora = AHORA_DE_PRUEBA;

describe.skipIf(base === null)(
  "H1: un administrador de plataforma no entra a una empresa por una invitación",
  { timeout: LIMITE_EN_MS },
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entorno: ReturnType<typeof crearEntornoDePrueba>;
    let dueno: pg.Client;
    let tokens: Tokens;
    let casos: CasosDeUsoDeIdentidad;
    let apoyo: ReturnType<typeof crearApoyoDeTraspaso>;

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entorno = crearEntornoDePrueba(propia.base, 10);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      tokens = crearTokensHmac(randomBytes(32));
      casos = crearCasosDeUsoDeIdentidad({
        transacciones: entorno,
        tokens,
        reglas: REGLAS_DE_EMPRESA,
      });
      apoyo = crearApoyoDeTraspaso(entorno, dueno);
    }, LIMITE_EN_MS);
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await propia.destruir();
    }, LIMITE_EN_MS);

    const aceptar = (token: string, email: string) =>
      casos.aceptarInvitacion({
        token,
        emailAutenticado: email,
        usuarioAuth: usuarioDePrueba(email),
        marcaDeEntrada: MARCA_PRINCIPAL_DE_PRUEBA,
        ahora,
      });
    const invitar = (e: Escenario, email: string, rol: "ADMINISTRADOR" | "OPERADOR" = "OPERADOR") =>
      casos.invitarUsuario(e.ctx, { email, rol, sucursales: [e.sucursal] });
    const cantidades = async (e: Escenario, email: string) => ({
      invitaciones: await apoyo.contar("select count(*) as n from invitacion where email = $1", [
        email,
      ]),
      trabajos: await apoyo.contar(
        "select count(*) as n from trabajo where empresa_id = $1 and tipo = 'enviar_invitacion'",
        [e.empresa],
      ),
      auditoria: await apoyo.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'INVITACION_EMITIDA'",
        [e.empresa],
      ),
      personas: await apoyo.contar("select count(*) as n from persona where email = $1", [email]),
    });
    const RECHAZO = { ok: false, error: "EMAIL_DE_ADMIN_PLATAFORMA" };

    it("(4) invitar el email de un administrador activo falla y no deja nada escrito, ni siquiera con otro rol o en mayúsculas", async () => {
      const e = await apoyo.escenario();
      const antes = await apoyo.foto([e.empresa]);
      for (const email of [
        EMAIL_DE_ADMIN_DE_PRUEBA,
        EMAIL_DE_ADMIN_DE_PRUEBA.toUpperCase(),
        ` ${EMAIL_DE_ADMIN_DE_PRUEBA} `,
      ]) {
        for (const rol of ["OPERADOR", "ADMINISTRADOR"] as const) {
          expect(await invitar(e, email, rol), `${email} ${rol}`).toEqual(RECHAZO);
        }
      }
      expect(await apoyo.foto([e.empresa])).toBe(antes);
      expect(await cantidades(e, EMAIL_DE_ADMIN_DE_PRUEBA)).toEqual({
        invitaciones: 0,
        trabajos: 0,
        auditoria: 0,
        personas: 0,
      });
    });

    it("idempotencia: repetir el pedido da el mismo rechazo y sigue sin escribir nada", async () => {
      const e = await apoyo.escenario();
      const antes = await apoyo.foto([e.empresa]);
      const resultados = [];
      for (let i = 0; i < 3; i += 1) resultados.push(await invitar(e, EMAIL_DE_ADMIN_DE_PRUEBA));
      expect(resultados).toEqual([RECHAZO, RECHAZO, RECHAZO]);
      expect(await apoyo.foto([e.empresa])).toBe(antes);
    });

    it("concurrencia: dos pedidos a la vez desde dos empresas distintas fallan los dos y no queda ninguna invitación", async () => {
      const a = await apoyo.escenario();
      const b = await apoyo.escenario();
      const [ra, rb] = await Promise.all([
        invitar(a, EMAIL_DE_ADMIN_DE_PRUEBA),
        invitar(b, EMAIL_DE_ADMIN_DE_PRUEBA),
      ]);
      expect([ra, rb]).toEqual([RECHAZO, RECHAZO]);
      expect(await cantidades(a, EMAIL_DE_ADMIN_DE_PRUEBA)).toMatchObject({ invitaciones: 0 });
    });

    it("un administrador DADO DE BAJA sí puede ser invitado; gerente y administrador invitan a una persona común", async () => {
      const e = await apoyo.escenario();
      const baja = emailAlAzar("ex-admin");
      await dueno.query(
        "insert into admin_plataforma (id, email, rol, activo) values ($1, $2, 'SOPORTE', false)",
        [randomUUID(), baja],
      );
      expect((await invitar(e, baja)).ok).toBe(true);
      const admin = await apoyo.miembro(e, "ADMINISTRADOR");
      for (const ctx of [e.ctx, admin.ctx]) {
        const r = await casos.invitarUsuario(ctx, {
          email: emailAlAzar("comun"),
          rol: "OPERADOR",
          sucursales: [e.sucursal],
        });
        expect(r.ok).toBe(true);
      }
    });

    it("reenviar: si el email pasó a ser de un administrador después de emitida la invitación, el reenvío falla y la de origen sigue pendiente", async () => {
      const e = await apoyo.escenario();
      const email = emailAlAzar("luego-admin");
      const emitida = await invitar(e, email);
      if (!emitida.ok) throw new Error("no se pudo invitar");
      await dueno.query("insert into admin_plataforma (id, email, rol) values ($1, $2, 'ADMIN')", [
        randomUUID(),
        email,
      ]);
      const antes = await apoyo.foto([e.empresa]);
      const r = await casos.reenviarInvitacion(e.ctx, { invitacionId: emitida.valor.invitacionId });
      expect(r).toEqual(RECHAZO);
      expect(await apoyo.foto([e.empresa])).toBe(antes);
      expect(
        await apoyo.filas("select estado from invitacion where id = $1", [
          emitida.valor.invitacionId,
        ]),
      ).toEqual([{ estado: "PENDIENTE" }]);
    });

    it("(defensa en la aceptación) una invitación pendiente de quien después fue dado de alta como administrador NO se acepta: no queda persona, membresía ni vínculo, y sigue pendiente", async () => {
      const e = await apoyo.escenario();
      const email = emailAlAzar("luego-admin");
      const emitida = await invitar(e, email);
      if (!emitida.ok) throw new Error("no se pudo invitar");
      const token = tokens.derivar(emitida.valor.invitacionId);
      await dueno.query("insert into admin_plataforma (id, email, rol) values ($1, $2, 'ADMIN')", [
        randomUUID(),
        email,
      ]);
      const antes = await apoyo.foto([e.empresa]);

      const r = await aceptar(token, email);

      // Responde como una invitación que no existe (texto ya aprobado): no revela que el email es de un administrador.
      expect(r).toEqual({ ok: false, error: "INVITACION_NO_ENCONTRADA" });
      expect(await apoyo.foto([e.empresa])).toBe(antes);
      expect((await cantidades(e, email)).personas).toBe(0);
      expect(
        await apoyo.filas("select estado from invitacion where id = $1", [
          emitida.valor.invitacionId,
        ]),
      ).toEqual([{ estado: "PENDIENTE" }]);
      // Repetir el intento da lo mismo.
      expect(await aceptar(token, email)).toEqual({ ok: false, error: "INVITACION_NO_ENCONTRADA" });
    });

    it("sin administrador de por medio, la misma invitación SÍ se acepta (la defensa no rompe el camino normal)", async () => {
      const e = await apoyo.escenario();
      const email = emailAlAzar("normal");
      const emitida = await invitar(e, email);
      if (!emitida.ok) throw new Error("no se pudo invitar");
      const r = await aceptar(tokens.derivar(emitida.valor.invitacionId), email);
      expect(r.ok).toBe(true);
      expect((await cantidades(e, email)).personas).toBe(1);
    });

    it("C-12 de la auditoría da 0 filas después de todos los casos", async () => {
      const filas = await apoyo.filas(
        `SELECT a.id, a.email FROM admin_plataforma a
           JOIN persona p ON p.email = a.email
          WHERE a.activo AND (EXISTS (SELECT 1 FROM membresia m WHERE m.persona_id = p.id)
                           OR EXISTS (SELECT 1 FROM membresia_tenant mt WHERE mt.persona_id = p.id))`,
      );
      expect(filas).toEqual([]);
    });
  },
);

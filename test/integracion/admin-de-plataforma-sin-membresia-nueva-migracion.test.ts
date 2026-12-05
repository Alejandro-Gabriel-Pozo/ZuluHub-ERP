import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { EMAIL_DE_ADMIN_DE_PRUEBA } from "./admins-de-prueba";
import { crearBaseAparte, crearEmpresaActiva, crearEntornoDePrueba } from "./entorno";
import {
  crearInvitacionDeBase,
  crearMembresiaDeBase,
  crearPersonaDeBase,
  emailAlAzar,
  incluirEmpresa,
} from "./fixtures-identidad";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { sufijoUnico } from "./unicos";

/**
 * La migración 0137 (H1): la base no deja que un administrador de plataforma ACTIVO reciba una invitación o una
 * membresía nueva. Se prueba en SQL, con el dueño de la base: el rechazo de cada tabla con el nombre de su restricción,
 * que un email sin normalizar no lo esquiva, que un administrador dado de baja no cuenta, que la función no se
 * concede a nadie (no se puede preguntar «¿es administrador?»), que falla cerrado si su dueño no evade la RLS, que
 * no toca lo existente y su reversión.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const NOMBRE = "0137_admin_de_plataforma_sin_membresia_nueva.sql";

describe.skipIf(base === null)("0137: un administrador de plataforma sin membresía nueva", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entorno: ReturnType<typeof crearEntornoDePrueba>;
  let dueno: pg.Client;
  let tenant: string;
  let empresa: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDePrueba(propia.base, 5);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    const e = await crearEmpresaActiva(entorno);
    tenant = e.tenant;
    empresa = e.empresa;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  /** Un administrador nuevo (por defecto activo) con un email al azar. */
  const nuevoAdmin = async (activo = true): Promise<string> => {
    const email = emailAlAzar("admin");
    await dueno.query(
      "insert into admin_plataforma (id, email, rol, activo) values ($1, $2, 'ADMIN', $3)",
      [randomUUID(), email, activo],
    );
    return email;
  };
  const restriccionDe = async (accion: Promise<unknown>): Promise<string | null> => {
    try {
      await accion;
      return null;
    } catch (error) {
      const e = error as { code?: string; constraint?: string };
      if (e.code !== "23514") throw error;
      return e.constraint ?? null;
    }
  };
  const invitar = (email: string, tipo: "USUARIO" | "ALTA_GERENTE" = "USUARIO") =>
    crearInvitacionDeBase(dueno, { tenant, email, tipo });

  it("una invitación nueva para el email de un administrador activo se rechaza, de cualquier tipo", async () => {
    for (const tipo of ["USUARIO", "ALTA_GERENTE"] as const) {
      expect(await restriccionDe(invitar(EMAIL_DE_ADMIN_DE_PRUEBA, tipo))).toBe(
        "invitacion_email_de_admin_de_plataforma",
      );
    }
    const { rows } = await dueno.query("select 1 from invitacion where email = $1", [
      EMAIL_DE_ADMIN_DE_PRUEBA,
    ]);
    expect(rows).toEqual([]);
  });

  it("un email que no es de un administrador, o es de uno dado de baja, sigue pudiendo recibir invitación", async () => {
    expect(await restriccionDe(invitar(emailAlAzar("libre")))).toBeNull();
    const dadoDeBaja = await nuevoAdmin(false);
    expect(await restriccionDe(invitar(dadoDeBaja))).toBeNull();
  });

  it("un email sin normalizar tampoco esquiva el chequeo (la función compara como la base guarda el del administrador)", async () => {
    const { rows } = await dueno.query<{ es: boolean }>(
      "select email_es_de_admin_activo($1) as es",
      [`  ${EMAIL_DE_ADMIN_DE_PRUEBA.toUpperCase()}  `],
    );
    expect(rows[0]?.es).toBe(true);
    const libre = await dueno.query<{ es: boolean }>("select email_es_de_admin_activo($1) as es", [
      emailAlAzar("otro"),
    ]);
    expect(libre.rows[0]?.es).toBe(false);
  });

  it("una membresía nueva para la persona del email de un administrador activo se rechaza (la defensa de la aceptación)", async () => {
    // La persona existe ANTES de que el email sea de un administrador (una invitación pendiente que se aceptaría después).
    const email = emailAlAzar("futuro-admin");
    const persona = await crearPersonaDeBase(dueno, email);
    await nuevoAdminConEmail(email);
    expect(await restriccionDe(crearMembresiaDeBase(dueno, empresa, persona.id, "OPERADOR"))).toBe(
      "membresia_persona_no_es_admin_de_plataforma",
    );
    expect(
      await restriccionDe(
        dueno.query(
          "insert into membresia_tenant (persona_id, tenant_id, rol) values ($1, $2, 'PROPIETARIO')",
          [persona.id, tenant],
        ),
      ),
    ).toBe("membresia_tenant_persona_no_es_admin_de_plataforma");
    const { rows } = await dueno.query(
      "select 1 from membresia where persona_id = $1 union all select 1 from membresia_tenant where persona_id = $1",
      [persona.id],
    );
    expect(rows).toEqual([]);
  });

  async function nuevoAdminConEmail(email: string, activo = true): Promise<void> {
    await dueno.query(
      "insert into admin_plataforma (id, email, rol, activo) values ($1, $2, 'ADMIN', $3)",
      [randomUUID(), email, activo],
    );
  }

  it("la membresía de una persona común, o de un administrador dado de baja, sigue pudiendo crearse", async () => {
    const comun = await crearPersonaDeBase(dueno);
    expect(await restriccionDe(crearMembresiaDeBase(dueno, empresa, comun.id))).toBeNull();
    const baja = await crearPersonaDeBase(dueno, emailAlAzar("ex-admin"));
    await nuevoAdminConEmail(baja.email, false);
    expect(await restriccionDe(crearMembresiaDeBase(dueno, empresa, baja.id))).toBeNull();
  });

  it("una persona que no existe no cambia el error de siempre: la rechaza la clave foránea, no el disparador", async () => {
    let error: { code?: string; constraint?: string } = {};
    try {
      await crearMembresiaDeBase(dueno, empresa, randomUUID());
    } catch (e) {
      error = e as typeof error;
    }
    expect(error.code).toBe("23503");
    expect(error.constraint).toBe("membresia_persona_id_fkey");
  });

  it("el sentido de siempre sigue: un administrador no se da de alta si su email ya tiene membresía", async () => {
    const persona = await crearPersonaDeBase(dueno, emailAlAzar("con-membresia"));
    await crearMembresiaDeBase(dueno, empresa, persona.id);
    expect(await restriccionDe(nuevoAdminConEmail(persona.email))).toBe(
      "admin_plataforma_sin_membresia",
    );
  });

  it("C-12 de la auditoría: ningún administrador activo con membresía ni invitación pendiente", async () => {
    const membresias = await dueno.query(
      `SELECT a.id, a.email FROM admin_plataforma a
         JOIN persona p ON p.email = a.email
        WHERE a.activo AND (EXISTS (SELECT 1 FROM membresia m WHERE m.persona_id = p.id)
                         OR EXISTS (SELECT 1 FROM membresia_tenant mt WHERE mt.persona_id = p.id))`,
    );
    const invitaciones = await dueno.query(
      `SELECT i.id, i.email FROM invitacion i JOIN admin_plataforma a ON a.email = i.email AND a.activo WHERE i.estado = 'PENDIENTE'`,
    );
    expect(membresias.rows).toEqual([]);
    expect(invitaciones.rows).toEqual([]);
  });

  it("incluir la empresa en una invitación válida sigue andando (la cabecera pasó el disparador)", async () => {
    const invitacion = await invitar(emailAlAzar("normal"));
    await expect(incluirEmpresa(dueno, invitacion, empresa)).resolves.toBeUndefined();
  });

  it("la función no se concede a nadie: ni PUBLIC ni los roles de la aplicación pueden preguntar si un email es de un administrador", async () => {
    for (const rol of [
      "pedernal_app",
      "pedernal_plataforma",
      "pedernal_grupo",
      "pedernal_trabajos",
    ]) {
      const { rows } = await dueno.query<{ puede: boolean }>(
        "select has_function_privilege($1, 'public.email_es_de_admin_activo(text)', 'EXECUTE') as puede",
        [rol],
      );
      expect(rows[0]?.puede, rol).toBe(false);
    }
    const publica = await dueno.query<{ n: string }>(
      `select count(*) as n from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where p.proname = 'email_es_de_admin_activo' and a.grantee = 0`,
    );
    expect(Number(publica.rows[0]?.n)).toBe(0);
  });

  it("FALLA CERRADO: si el dueño de la función no evade la RLS, rechaza en vez de dejar pasar todo", async () => {
    const rol = `sin_bypass_${sufijoUnico()}`;
    await dueno.query(`create role ${rol} nologin nosuperuser nobypassrls`);
    try {
      await dueno.query(`alter function public.email_es_de_admin_activo(text) owner to ${rol}`);
      let error: { code?: string } = {};
      try {
        await dueno.query("select email_es_de_admin_activo($1)", [EMAIL_DE_ADMIN_DE_PRUEBA]);
      } catch (e) {
        error = e as typeof error;
      }
      expect(error.code).toBe("42501");
      // Y los disparadores, que la llaman, también rechazan: nada pasa sin mirar.
      expect(await restriccionDeCualquierError(invitar(emailAlAzar("x")))).toBe("42501");
    } finally {
      await dueno.query(
        "alter function public.email_es_de_admin_activo(text) owner to current_user",
      );
      await dueno.query(`drop role ${rol}`);
    }
  });

  async function restriccionDeCualquierError(accion: Promise<unknown>): Promise<string | null> {
    try {
      await accion;
      return null;
    } catch (error) {
      return (error as { code?: string }).code ?? null;
    }
  }

  it("un email nulo no se decide: se rechaza (falla cerrado)", async () => {
    expect(
      await restriccionDeCualquierError(dueno.query("select email_es_de_admin_activo(null)")),
    ).toBe("22004");
  });

  it("es aditiva (no toca datos ni tablas) y su reversión quita todo y se puede repetir", async () => {
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8");
    // Solo crea funciones y disparadores: ninguna sentencia que cambie o borre datos o tablas.
    const sentencias =
      sql
        .replace(/--.*$/gm, "")
        .match(/^\s*(CREATE|ALTER|DROP|UPDATE|DELETE|INSERT|TRUNCATE|GRANT|REVOKE)\s+\w+/gim) ?? [];
    const verbos = new Set(sentencias.map((s) => s.trim().toUpperCase().replace(/\s+/g, " ")));
    expect([...verbos].sort()).toEqual(["CREATE FUNCTION", "CREATE TRIGGER", "REVOKE ALL"]);

    const reversion = await readFile(
      join(
        CARPETA_DE_MIGRACIONES,
        "reversiones",
        "0137_revertir_admin_de_plataforma_sin_membresia_nueva.sql",
      ),
      "utf8",
    );
    const contarInvitaciones = async () =>
      (await dueno.query<{ n: string }>("select count(*) as n from invitacion")).rows[0]?.n;
    const antes = await contarInvitaciones();
    await dueno.query(reversion);
    await dueno.query(reversion); // repetible
    const restos = await dueno.query<{ n: string }>(
      `select (select count(*) from pg_trigger where tgname in ('invitacion_sin_email_de_admin','membresia_sin_admin_de_plataforma','membresia_tenant_sin_admin_de_plataforma'))
            + (select count(*) from pg_proc where proname in ('email_es_de_admin_activo','invitacion_sin_email_de_admin','membresia_sin_admin_de_plataforma')) as n`,
    );
    expect(Number(restos.rows[0]?.n)).toBe(0);
    expect(await contarInvitaciones()).toBe(antes);
    // Sin los disparadores, la base vuelve a dejar pasar (es lo que la migración corrige).
    expect(await restriccionDe(invitar(EMAIL_DE_ADMIN_DE_PRUEBA))).toBeNull();
    // Y se puede volver a aplicar.
    await dueno.query(await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"));
    expect(await restriccionDe(invitar(EMAIL_DE_ADMIN_DE_PRUEBA))).toBe(
      "invitacion_email_de_admin_de_plataforma",
    );
  });
});

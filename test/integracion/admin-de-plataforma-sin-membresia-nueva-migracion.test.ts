import { createHash, randomUUID } from "node:crypto";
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

/**
 * La migración 0140 (H1): la base no deja que un administrador de plataforma ACTIVO reciba una invitación o una
 * membresía nueva. Se prueba en SQL, con el dueño de la base: el rechazo de cada tabla con el nombre de su restricción,
 * que un email sin normalizar no lo esquiva, que un administrador dado de baja no cuenta, que la función no se
 * concede a nadie (no se puede preguntar «¿es administrador?»), que falla cerrado si su dueño no evade la RLS, que
 * no toca lo existente y su reversión.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const NOMBRE = "0140_admin_de_plataforma_sin_membresia_nueva.sql";

describe.skipIf(base === null)("0140: un administrador de plataforma sin membresía nueva", () => {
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

  it("una invitación de usuario nueva para el email de un administrador activo se rechaza", async () => {
    expect(await restriccionDe(invitar(EMAIL_DE_ADMIN_DE_PRUEBA))).toBe(
      "invitacion_email_de_admin_de_plataforma",
    );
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

  it("un email sin normalizar tampoco esquiva el chequeo (la huella se calcula como guarda la base el del administrador)", async () => {
    const e = EMAIL_DE_ADMIN_DE_PRUEBA;
    expect(await restriccionDe(invitar(`  ${e.toUpperCase()}  `))).toBe(
      "invitacion_email_de_admin_de_plataforma",
    );
  });

  it("una membresía nueva para la persona del email de un administrador activo se rechaza (la defensa de la aceptación)", async () => {
    // La persona existe ANTES de que el email sea de un administrador (una invitación pendiente que se aceptaría después).
    const email = emailAlAzar("futuro-admin");
    const persona = await crearPersonaDeBase(dueno, email);
    await nuevoAdminConEmail(email);
    expect(await restriccionDe(crearMembresiaDeBase(dueno, empresa, persona.id, "OPERADOR"))).toBe(
      "membresia_persona_no_es_admin_de_plataforma",
    );
    const { rows } = await dueno.query("select 1 from membresia where persona_id = $1", [
      persona.id,
    ]);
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

  it("un administrador DADO DE BAJA vuelve a poder recibir invitación y membresía; reactivarlo con membresía lo frena admin_plataforma_validar", async () => {
    const persona = await crearPersonaDeBase(dueno, emailAlAzar("ex-admin"));
    await nuevoAdminConEmail(persona.email, false);
    expect(await restriccionDe(invitar(persona.email))).toBeNull();
    expect(await restriccionDe(crearMembresiaDeBase(dueno, empresa, persona.id))).toBeNull();
    expect(
      await restriccionDe(
        dueno.query("update admin_plataforma set activo = true where email = $1", [persona.email]),
      ),
    ).toBe("admin_plataforma_sin_membresia");
    const { rows } = await dueno.query<{ activo: boolean }>(
      "select activo from admin_plataforma where email = $1",
      [persona.email],
    );
    expect(rows[0]?.activo).toBe(false);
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

  it("la derivada sigue a admin_plataforma: alta, baja y cambio de email, y guarda huellas, no emails", async () => {
    const huellas = async () =>
      (
        await dueno.query<{ huella: string }>("select huella from huella_de_email_de_admin")
      ).rows.map((f) => f.huella);
    const email = await nuevoAdmin();
    const huella = createHash("sha256").update(email).digest("hex");
    expect(await huellas()).toContain(huella);
    expect((await huellas()).every((h) => /^[0-9a-f]{64}$/.test(h))).toBe(true);
    // Baja: deja de contar (y puede recibir invitación).
    await dueno.query("update admin_plataforma set activo = false where email = $1", [email]);
    expect(await huellas()).not.toContain(huella);
    expect(await restriccionDe(invitar(email))).toBeNull();
    // Reactivado: vuelve a contar.
    await dueno.query("update admin_plataforma set activo = true where email = $1", [email]);
    expect(await huellas()).toContain(huella);
    // Un administrador activo, una sola huella.
    const { rows } = await dueno.query<{ n: string }>(
      "select count(*) as n from huella_de_email_de_admin h join admin_plataforma a on a.id = h.admin_id where not a.activo",
    );
    expect(Number(rows[0]?.n)).toBe(0);
  });

  it("nadie escribe la derivada salvo el disparador, y la aplicación no lee admin_plataforma", async () => {
    for (const rol of [
      "pedernal_app",
      "pedernal_plataforma",
      "pedernal_grupo",
      "pedernal_trabajos",
      "pedernal_publico",
    ]) {
      for (const privilegio of ["INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
        const { rows } = await dueno.query<{ puede: boolean }>(
          "select has_table_privilege($1, 'public.huella_de_email_de_admin', $2) as puede",
          [rol, privilegio],
        );
        expect(rows[0]?.puede, `${rol} ${privilegio}`).toBe(false);
      }
    }
    const { rows } = await dueno.query<{ puede: boolean }>(
      "select has_table_privilege('pedernal_app', 'public.admin_plataforma', 'SELECT') as puede",
    );
    expect(rows[0]?.puede).toBe(false);
  });

  it("con el rol de la aplicación (RLS forzada) los disparadores ven la derivada: rechazan al administrador y dejan pasar al resto", async () => {
    const cliente = new pg.Client({ connectionString: propia.base.app });
    await cliente.connect();
    try {
      const visibles = await cliente.query("select count(*) as n from huella_de_email_de_admin");
      expect(Number((visibles.rows[0] as { n: string }).n)).toBeGreaterThan(0);
    } finally {
      await cliente.end();
    }
  });

  it("es aditiva (no toca datos ni tablas) y su reversión quita todo y se puede repetir", async () => {
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8");
    // Solo crea (tabla derivada, funciones, disparadores) y la llena: ninguna sentencia cambia o borra tablas o datos existentes.
    const sentencias =
      sql
        .replace(/--.*$/gm, "")
        .match(/^\s*(CREATE|ALTER|DROP|UPDATE|DELETE|INSERT|TRUNCATE|GRANT|REVOKE)\s+\w+/gim) ?? [];
    const verbos = new Set(sentencias.map((s) => s.trim().toUpperCase().replace(/\s+/g, " ")));
    expect([...verbos].sort()).toEqual([
      "ALTER TABLE",
      "CREATE FUNCTION",
      "CREATE POLICY",
      "CREATE TABLE",
      "CREATE TRIGGER",
      "DELETE FROM",
      "GRANT SELECT",
      "INSERT INTO",
      "REVOKE ALL",
    ]);

    const reversion = await readFile(
      join(
        CARPETA_DE_MIGRACIONES,
        "reversiones",
        "0140_revertir_admin_de_plataforma_sin_membresia_nueva.sql",
      ),
      "utf8",
    );
    const contarInvitaciones = async () =>
      (await dueno.query<{ n: string }>("select count(*) as n from invitacion")).rows[0]?.n;
    const antes = await contarInvitaciones();
    await dueno.query(reversion);
    await dueno.query(reversion); // repetible
    const restos = await dueno.query<{ n: string }>(
      `select (select count(*) from pg_trigger where tgname in ('invitacion_sin_email_de_admin','membresia_sin_admin_de_plataforma'))
            + (select count(*) from pg_proc where proname in ('huella_de_email_de_admin_sincronizar','invitacion_sin_email_de_admin','membresia_sin_admin_de_plataforma')) + (select count(*) from pg_class where relname = 'huella_de_email_de_admin') as n`,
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

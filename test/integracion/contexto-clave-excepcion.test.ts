import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * H-BASE-09 (AUD-AISL-2, decisión del dueño DEC-AUD-004): `contexto_clave` (los secretos de firma del contexto) es una EXCEPCIÓN DOCUMENTADA a «toda tabla con RLS forzada»:
 * tiene RLS activo, SIN políticas y SIN FORCE, y NINGÚN rol de la aplicación tiene privilegio sobre ella. No se «arregla» con FORCE: `contexto_firmado()` (SECURITY DEFINER, la ÚNICA
 * del esquema) corre como dueño y es la única vía al secreto; con FORCE el propio dueño vería cero filas y se rompería toda la autorización.
 *
 * Esta prueba FALLA si alguien cambia el diseño: un GRANT a un rol (por tabla o por columna), una política, FORCE o una segunda SECURITY DEFINER obligan a decidirlo de nuevo.
 * La lista de tablas sin RLS forzado (con esta excepción y su motivo) vive en `respaldo-rol.test.ts`; la lectura con SQL arbitrario por los cuatro roles de uso, en `contexto-firmado.test.ts`.
 * El único otro lector es `pedernal_respaldo` (SELECT sobre todo el esquema, 0012): el respaldo tiene que poder restaurar la clave. Un cambio ahí también se decide.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

/** Los roles de la aplicación (todos: nadie puede ver los secretos) y la forma de entrar con cada uno. */
const ROLES_DE_LA_APLICACION = [
  "pedernal_app",
  "pedernal_autenticacion",
  "pedernal_autenticacion_plataforma",
  "pedernal_captacion",
  "pedernal_formulario",
  "pedernal_grupo",
  "pedernal_plataforma",
  "pedernal_plataforma_lectura",
  "pedernal_publico",
  "pedernal_trabajos",
] as const;

/** Conexiones reales con cada rol que tiene LOGIN en la base de pruebas (el rol de autenticación de plataforma no lo tiene: se mira por catálogo). */
const CONEXIONES = (b: BaseDePruebas) =>
  [
    ["pedernal_app", b.app],
    ["pedernal_autenticacion", b.autenticacion],
    ["pedernal_captacion", b.captacion],
    ["pedernal_formulario", b.formulario],
    ["pedernal_grupo", b.grupo],
    ["pedernal_plataforma", b.plataforma],
    ["pedernal_publico", b.publico],
    ["pedernal_trabajos", b.trabajos],
  ] as const;

describe.skipIf(base === null)("H-BASE-09: contexto_clave, excepción documentada", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  it("los roles de la aplicación existen todos en la lista de esta prueba (un rol nuevo obliga a decidir si ve los secretos)", async () => {
    const { rows } = await dueno.query<{ rolname: string }>(
      "select rolname from pg_roles where rolname like 'pedernal\\_%' and rolname <> 'pedernal_respaldo' order by 1",
    );
    expect(rows.map((r) => r.rolname)).toEqual([...ROLES_DE_LA_APLICACION].sort());
  });

  it("ningún rol de la aplicación (ni PUBLIC) tiene privilegio alguno sobre la tabla ni sobre sus columnas", async () => {
    const privilegios = [
      "SELECT",
      "INSERT",
      "UPDATE",
      "DELETE",
      "TRUNCATE",
      "REFERENCES",
      "TRIGGER",
    ];
    for (const rol of ROLES_DE_LA_APLICACION) {
      for (const privilegio of privilegios) {
        const { rows } = await dueno.query<{ puede: boolean }>(
          "select has_table_privilege($1, 'public.contexto_clave', $2) as puede",
          [rol, privilegio],
        );
        expect(rows[0]?.puede, `${rol} ${privilegio}`).toBe(false);
      }
      const { rows } = await dueno.query<{ puede: boolean }>(
        "select has_any_column_privilege($1, 'public.contexto_clave', 'SELECT, INSERT, UPDATE, REFERENCES') as puede",
        [rol],
      );
      expect(rows[0]?.puede, `${rol} por columna`).toBe(false);
    }
    // La lista de control de acceso (ACL) de la tabla: solo el dueño y el rol de respaldo (SELECT), y ninguna columna con privilegios propios.
    const acl = await dueno.query<{ quien: string; privilegio: string }>(
      `select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as quien, a.privilege_type as privilegio
         from pg_class c, aclexplode(c.relacl) a
        where c.oid = 'public.contexto_clave'::regclass
          and a.grantee <> c.relowner`,
    );
    expect(acl.rows).toEqual([{ quien: "pedernal_respaldo", privilegio: "SELECT" }]);
    const columnas = await dueno.query(
      "select 1 from pg_attribute where attrelid = 'public.contexto_clave'::regclass and attacl is not null",
    );
    expect(columnas.rowCount).toBe(0);
  });

  it("sigue con RLS activo, SIN FORCE y SIN políticas: agregar una política o FORCE rompe esta prueba y obliga a decidirlo", async () => {
    const { rows } = await dueno.query<{ rls: boolean; forzado: boolean; politicas: string }>(
      `select c.relrowsecurity as rls, c.relforcerowsecurity as forzado,
              (select count(*) from pg_policy p where p.polrelid = c.oid)::text as politicas
         from pg_class c where c.oid = 'public.contexto_clave'::regclass`,
    );
    expect(rows[0]).toEqual({ rls: true, forzado: false, politicas: "0" });
  });

  it("contexto_firmado() es la ÚNICA función SECURITY DEFINER de la base (en todos los esquemas propios)", async () => {
    const { rows } = await dueno.query<{ esquema: string; nombre: string }>(
      `select n.nspname as esquema, p.proname as nombre
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where p.prosecdef and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%'
        order by 1, 2`,
    );
    expect(rows).toEqual([{ esquema: "public", nombre: "contexto_firmado" }]);
  });

  it("cada rol con conexión recibe «permiso denegado» (42501) al leer la tabla, aun con un contexto firmado válido", async () => {
    for (const [rol, url] of CONEXIONES(b())) {
      const c = new pg.Client({ connectionString: url });
      await c.connect();
      try {
        await expect(
          c.query("select count(*) from public.contexto_clave"),
          rol,
        ).rejects.toMatchObject({ code: "42501" });
      } finally {
        await c.end();
      }
    }
    await conAppDe(aparte.base, m, async (s) => {
      const r = await s.intentar("select count(*) from public.contexto_clave");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.codigo).toBe("42501");
    });
  });

  it("y sin embargo contexto_firmado() sigue funcionando: la sesión de la aplicación ve su empresa (lee el secreto por dentro)", async () => {
    await conAppDe(aparte.base, m, async (s) => {
      const r = await s.intentar("select app_empresa_id()::text as empresa");
      expect(r.ok && r.rows[0]?.["empresa"]).toBe(m.empresa);
    });
  });
});

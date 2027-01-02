import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { empresaConPortal, montarPortal, type Montaje } from "./portal-apoyo";

/**
 * 0482 contra Postgres real con el rol público: con la variable de la empresa A no sale ninguna fila de B, sin variable no sale ninguna, las variables mueren con la
 * transacción (misma conexión) y solo se leen las columnas otorgadas. El sitio apagado no se lee.
 */
const base = inject("baseDePruebas");

/** Cada lectura y la columna que dice de quién es la fila. */
const LECTURAS = [
  { tabla: "sitio_de_empresa", columna: "empresa_id", de: "empresa" },
  { tabla: "empresa", columna: "id", de: "empresa" },
  { tabla: "tenant", columna: "id", de: "tenant" },
  { tabla: "portal_tarjeta", columna: "empresa_id", de: "empresa" },
  { tabla: "sucursal", columna: "empresa_id", de: "empresa" },
  { tabla: "vidriera_publica", columna: "empresa_id", de: "empresa" },
  { tabla: "cuenta_de_imagen_declarada", columna: "empresa_id", de: "empresa" },
  { tabla: "modulo_de_empresa", columna: "empresa_id", de: "empresa" },
  { tabla: "plan_de_tenant", columna: "tenant_id", de: "tenant" },
  { tabla: "ajuste_de_perilla", columna: "tenant_id", de: "tenant" },
] as const;

type Duenio = Readonly<{ empresa: string; tenant: string }>;

describe.skipIf(base === null)("sitio de la empresa: lectura pública (0482)", () => {
  let c: Montaje;
  let publico: pg.Client;
  let a: Duenio;
  let b: Duenio;

  const armar = async (): Promise<Duenio> => {
    const { e } = await empresaConPortal(c);
    const { rows } = await c.dueno.query<{ tenant_id: string; persona: string }>(
      "select tenant_id, (select id from persona limit 1) as persona from empresa where id = $1",
      [e.empresa],
    );
    const { tenant_id: tenant, persona } = rows[0] as { tenant_id: string; persona: string };
    const portal = randomUUID();
    await c.dueno.query(
      "insert into portal_de_empresa (id, empresa_id, codigo) values ($1, $2, $3)",
      [portal, e.empresa, randomBytes(16).toString("base64url")],
    );
    await c.dueno.query(
      "insert into portal_tarjeta (portal_id, sucursal_id, empresa_id, orden) values ($1, $2, $3, 0)",
      [portal, e.sucursal, e.empresa],
    );
    await c.dueno.query(
      `insert into cuenta_de_imagen_declarada (empresa_id, proveedor, cuenta, clave_idempotencia, huella, declarada_por)
       values ($1, 'CLOUDINARY', 'mi-cuenta', $2, $3, $4)`,
      [e.empresa, randomBytes(16).toString("base64url"), "a".repeat(64), persona],
    );
    await c.dueno.query(
      "insert into sitio_de_empresa (empresa_id, titulo, publicado, creado_por) values ($1, 'Sitio de prueba', true, $2)",
      [e.empresa, persona],
    );
    return { empresa: e.empresa, tenant };
  };

  /** Una transacción del rol público con las dos variables como las fija la lectura: locales (`true`). */
  const leyendoComo = async <T>(duenio: Duenio | null, trabajo: () => Promise<T>): Promise<T> => {
    await publico.query("begin read only isolation level repeatable read");
    try {
      if (duenio !== null) {
        await publico.query(
          "select set_config('app.empresa_del_sitio', $1, true), set_config('app.tenant_del_sitio', $2, true)",
          [duenio.empresa, duenio.tenant],
        );
      }
      return await trabajo();
    } finally {
      await publico.query("rollback");
    }
  };

  const duenios = async (tabla: string, columna: string): Promise<string[]> =>
    (await publico.query<{ d: string }>(`select ${columna}::text as d from ${tabla}`)).rows.map(
      (f) => f.d,
    );

  beforeAll(async () => {
    if (base === null) return;
    c = await montarPortal(base);
    a = await armar();
    b = await armar();
    publico = new pg.Client({ connectionString: c.propia.base.publico });
    await publico.connect();
  });
  afterAll(async () => {
    await publico.end();
    await c.cerrar();
  });

  it.each(LECTURAS)("$tabla: con la variable de A salen filas de A y ninguna de B", async (l) => {
    // `ajuste_de_perilla` puede no tener filas: alcanza con que ninguna sea de B.
    const filas = await leyendoComo(a, () => duenios(l.tabla, l.columna));
    if (l.tabla !== "ajuste_de_perilla") expect(filas.length).toBeGreaterThan(0);
    expect(filas.filter((d) => d !== a[l.de])).toEqual([]);
    const deB = await leyendoComo(b, () => duenios(l.tabla, l.columna));
    expect(deB.filter((d) => d !== b[l.de])).toEqual([]);
  });

  it("las versiones de plan que salen son solo las asignadas al tenant del sitio", async () => {
    const vistas = await leyendoComo(a, () => duenios("version_de_plan", "id"));
    const { rows } = await c.dueno.query<{ id: string }>(
      "select version_de_plan_id as id from plan_de_tenant where tenant_id = $1",
      [a.tenant],
    );
    expect(vistas.length).toBeGreaterThan(0);
    expect(vistas.filter((v) => !rows.some((r) => r.id === v))).toEqual([]);
  });

  it("sin dueño del host no sale ninguna fila", async () => {
    for (const l of LECTURAS) {
      expect(await leyendoComo(null, () => duenios(l.tabla, l.columna)), l.tabla).toEqual([]);
    }
  });

  it("las variables mueren con la transacción: la siguiente, en la MISMA conexión, no ve nada", async () => {
    await publico.query("begin");
    await publico.query("select set_config('app.empresa_del_sitio', $1, true)", [a.empresa]);
    expect(await duenios("sitio_de_empresa", "empresa_id")).toEqual([a.empresa]);
    await publico.query("commit");
    expect(await duenios("sitio_de_empresa", "empresa_id")).toEqual([]);
    expect(await duenios("portal_tarjeta", "empresa_id")).toEqual([]);
  });

  it.each(["id", "creado_por", "creado_en", "actualizado_en", "version", "publicado"])(
    "el rol público no puede pedir la columna %s del sitio",
    async (columna) => {
      await expect(
        leyendoComo(a, () => publico.query(`select ${columna} from sitio_de_empresa`)),
      ).rejects.toMatchObject({ code: "42501" });
    },
  );

  it("un sitio apagado no se lee", async () => {
    await c.dueno.query("update sitio_de_empresa set publicado = false where empresa_id = $1", [
      a.empresa,
    ]);
    expect(await leyendoComo(a, () => duenios("sitio_de_empresa", "empresa_id"))).toEqual([]);
  });
});

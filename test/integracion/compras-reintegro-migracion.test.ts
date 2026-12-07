import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { MEDIOS_DE_PAGO } from "../../src/modulos/compras/dominio/pago";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, crearMundo, intentoDelDueno, sinConfirmar, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES, baseConMigraciones } from "./marcas-apoyo";

/**
 * Migración 0136 (Compras CP-4a): el reintegro de un proveedor y sus medios. Contra una base real, con SQL directo del dueño (los disparadores y las restricciones valen aun para él): la suma de los medios es EXACTAMENTE lo
 * reintegrado, el EFECTIVO entra desde 0144 (CP-4b), el importe es mayor que cero y cabe en un asiento, la fecha no es futura, el proveedor tiene el rol PROVEEDOR, el espejo es una sola vez, del mismo reintegro y con sus mismos
 * datos; las dos son de SOLO INSERCIÓN; la reversión frena con filas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0136_reintegro_de_proveedor.sql";
const REVERSION = () =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0136_revertir_reintegro_de_proveedor.sql"),
    "utf8",
  );

describe.skipIf(base === null)("0136: reintegro del proveedor", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Medio = Readonly<{ medio: string; importe: string }>;
  type Opciones = {
    importe?: string;
    medios?: readonly Medio[];
    fecha?: string;
    proveedor?: string;
    empresa?: string;
    motivo?: string | null;
  };

  /** Un reintegro con sus medios en UNA transacción; lanza lo que rechace la base (al insertar o al confirmar). Devuelve el id del reintegro. */
  const reintegroDeBase = async (o: Opciones = {}): Promise<string> => {
    const id = randomUUID();
    const empresa = o.empresa ?? m.empresa;
    const medios = o.medios ?? [{ medio: "TRANSFERENCIA", importe: o.importe ?? "100.00" }];
    await dueno.query("begin");
    try {
      await dueno.query(
        `insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          empresa,
          o.proveedor ?? proveedor,
          o.fecha ?? "2026-10-10",
          o.importe ?? "100.00",
          o.motivo === undefined ? "El proveedor devolvió el anticipo" : o.motivo,
          claveDeCompra(),
          huellaAlAzar(),
          m.persona,
        ],
      );
      let n = 1;
      for (const x of medios) {
        await dueno.query(
          "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, $3, $4, $5)",
          [empresa, id, n++, x.medio, x.importe],
        );
      }
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
    return id;
  };
  const rechaza = async (trabajo: () => Promise<unknown>, patron: RegExp) => {
    await expect(trabajo()).rejects.toThrow(patron);
  };
  const cuantos = async (tabla: string, donde = "true", args: readonly unknown[] = []) =>
    (
      await dueno.query<{ n: number }>(`select count(*)::int as n from ${tabla} where ${donde}`, [
        ...args,
      ])
    ).rows[0]?.n;
  const espejo = (
    reintegro: string,
    o: {
      importe?: string;
      fecha?: string;
      motivo?: string | null;
      motivoOriginal?: string | null;
    } = {},
  ) =>
    dueno.query(
      `insert into reintegro_de_proveedor (empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        m.empresa,
        proveedor,
        o.fecha ?? "2026-10-10",
        o.importe ?? "100.00",
        o.motivoOriginal ?? null,
        claveDeCompra(),
        huellaAlAzar(),
        reintegro,
        o.motivo === undefined ? "Se cargó mal" : o.motivo,
        m.persona,
      ],
    );

  it("un reintegro con medios que suman lo reintegrado se guarda, con uno o varios medios", async () => {
    const uno = await reintegroDeBase({ importe: "30000.00" });
    expect(await cuantos("medio_de_reintegro", "reintegro_id = $1", [uno])).toBe(1);
    const varios = await reintegroDeBase({
      importe: "100.00",
      medios: [
        { medio: "TRANSFERENCIA", importe: "60.00" },
        { medio: "QR", importe: "40.00" },
      ],
    });
    expect(await cuantos("medio_de_reintegro", "reintegro_id = $1", [varios])).toBe(2);
  });

  it("con 0144 el efectivo entra a la base, solo o junto a otros medios; un medio que no está en la lista sigue rechazado", async () => {
    const solo = await reintegroDeBase({ medios: [{ medio: "EFECTIVO", importe: "100.00" }] });
    expect(
      await cuantos("medio_de_reintegro", "reintegro_id = $1 and medio = 'EFECTIVO'", [solo]),
    ).toBe(1);
    const mixto = await reintegroDeBase({
      medios: [
        { medio: "EFECTIVO", importe: "40.00" },
        { medio: "TRANSFERENCIA", importe: "60.00" },
      ],
    });
    expect(await cuantos("medio_de_reintegro", "reintegro_id = $1", [mixto])).toBe(2);
    await rechaza(
      () => reintegroDeBase({ medios: [{ medio: "CHEQUE", importe: "100.00" }] }),
      /medio_de_reintegro_medio_ck/,
    );
  });

  it("la lista de medios de la base es la del dominio (una regla, un lugar): si difieren, falla", async () => {
    const r = await dueno.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'medio_de_reintegro'::regclass and conname = 'medio_de_reintegro_medio_ck'`,
    );
    const enLaBase = [...(r.rows[0]?.def ?? "").matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]).sort();
    expect(enLaBase).toEqual([...MEDIOS_DE_PAGO].sort());
  });

  it("el espejo no lleva medios y pasa; un original sin medios, o con otra suma, falla al confirmar", async () => {
    const id = await reintegroDeBase();
    await espejo(id);
    expect(
      await cuantos(
        "medio_de_reintegro",
        "reintegro_id in (select id from reintegro_de_proveedor where anula_a = $1)",
        [id],
      ),
    ).toBe(0);
    await rechaza(() => reintegroDeBase({ medios: [] }), /suma de los medios/);
    await rechaza(
      () => reintegroDeBase({ importe: "50.00", medios: [{ medio: "QR", importe: "49.00" }] }),
      /suma de los medios/,
    );
  });

  it("un proveedor anonimizado no admite reintegros (la base ya no le deja el rol de proveedor)", async () => {
    const anon = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por) values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Proveedor anonimizado', $3)`,
      [anon, m.empresa, m.persona],
    );
    await dueno.query(
      "update parte set estado = 'ANONIMIZADA', nombre = null, apellido = null, alias = null where id = $1",
      [anon],
    );
    await rechaza(() => reintegroDeBase({ proveedor: anon }), /anonimizada|es de un proveedor/);
  });

  it("la suma de los medios no puede ser distinta de lo reintegrado, ni haber un reintegro sin medios, ni repetir un medio, ni pasar de seis", async () => {
    await rechaza(
      () => reintegroDeBase({ importe: "100.00", medios: [{ medio: "QR", importe: "99.99" }] }),
      /suma de los medios/,
    );
    await rechaza(
      () => reintegroDeBase({ importe: "100.00", medios: [{ medio: "QR", importe: "100.01" }] }),
      /suma de los medios/,
    );
    await rechaza(() => reintegroDeBase({ medios: [] }), /suma de los medios/);
    await rechaza(
      () =>
        reintegroDeBase({
          importe: "100.00",
          medios: [
            { medio: "QR", importe: "50.00" },
            { medio: "QR", importe: "50.00" },
          ],
        }),
      /uno_por_medio_uk/,
    );
    await rechaza(
      () =>
        reintegroDeBase({
          importe: "70.00",
          medios: [1, 2, 3, 4, 5, 6, 7].map((i) => ({
            medio: [
              "TARJETA_DEBITO",
              "TARJETA_CREDITO",
              "TRANSFERENCIA",
              "QR",
              "OTRO",
              "QR",
              "OTRO",
            ][i - 1] as string,
            importe: "10.00",
          })),
        }),
      /numero_ck|uno_por_medio_uk/,
    );
    await rechaza(
      () => reintegroDeBase({ importe: "100.00", medios: [{ medio: "QR", importe: "0.00" }] }),
      /medio_de_reintegro_importe_ck/,
    );
  });

  it("el medio solo entra en la transacción de su reintegro, no después ni en un espejo", async () => {
    const id = await reintegroDeBase();
    await rechaza(
      () =>
        dueno.query(
          "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, 2, 'QR', 1)",
          [m.empresa, id],
        ),
      /transacción de su reintegro/,
    );
    await espejo(id);
    const [{ id: esp }] = (
      await dueno.query<{ id: string }>(
        "select id from reintegro_de_proveedor where anula_a = $1",
        [id],
      )
    ).rows as [{ id: string }];
    await rechaza(
      () =>
        dueno.query(
          "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, 1, 'QR', 100)",
          [m.empresa, esp],
        ),
      /transacción de su reintegro/,
    );
  });

  it("el importe es mayor que cero y cabe en un asiento; la moneda es pesos; la fecha no es futura ni infinita", async () => {
    for (const importe of ["0.00", "-1.00", "1000000000.00"]) {
      await rechaza(
        () => reintegroDeBase({ importe, medios: [{ medio: "QR", importe }] }),
        /reintegro_de_proveedor_importe_ck|medio_de_reintegro_importe_ck/,
      );
    }
    await reintegroDeBase({
      importe: "999999999.99",
      medios: [{ medio: "QR", importe: "999999999.99" }],
    });
    await rechaza(
      () => reintegroDeBase({ fecha: "2099-01-01" }),
      /fecha del cobro no puede ser futura/,
    );
    await rechaza(() => reintegroDeBase({ fecha: "infinity" }), /fecha_ck|futura/);
    await rechaza(
      () =>
        dueno.query(
          `insert into reintegro_de_proveedor (empresa_id, proveedor_id, fecha_de_cobro, importe, moneda, motivo, clave_idempotencia, huella, registrado_por)
           values ($1, $2, '2026-10-10', 1, 'USD', 'x', $3, $4, $5)`,
          [m.empresa, proveedor, claveDeCompra(), huellaAlAzar(), m.persona],
        ),
      /reintegro_de_proveedor_moneda_ck/,
    );
  });

  it("el motivo es obligatorio en el original y no está en el espejo, que lleva el de la anulación", async () => {
    await rechaza(() => reintegroDeBase({ motivo: null }), /espejo_ck/);
    const id = await reintegroDeBase();
    await rechaza(() => espejo(id, { motivo: null }), /espejo_ck/);
    await rechaza(() => espejo(id, { motivoOriginal: "no va en el espejo" }), /espejo_ck/);
    await espejo(id);
  });

  it("el proveedor es de la empresa y tiene el rol de proveedor; una parte de otra empresa no vale", async () => {
    const otroProveedor = await proveedorDeBase(dueno, otra);
    await rechaza(
      () => reintegroDeBase({ proveedor: otroProveedor }),
      /reintegro_de_proveedor_proveedor_fkey/,
    );
    await rechaza(
      () => reintegroDeBase({ empresa: otra.empresa }),
      /reintegro_de_proveedor_proveedor_fkey|registrado_por/,
    );
    // Una parte que no es proveedor (sin su rol) tampoco.
    const cliente = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por) values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Parte sin rol de proveedor', $3)`,
      [cliente, m.empresa, m.persona],
    );
    await rechaza(() => reintegroDeBase({ proveedor: cliente }), /el reintegro es de un proveedor/);
  });

  it("la clave de idempotencia es única por empresa", async () => {
    const clave = claveDeCompra();
    const crear = async (empresa: string, proveedorId: string, persona: string) => {
      const id = randomUUID();
      await dueno.query("begin");
      try {
        await dueno.query(
          `insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, motivo, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, '2026-10-10', 1, 'x', $4, $5, $6)`,
          [id, empresa, proveedorId, clave, huellaAlAzar(), persona],
        );
        await dueno.query(
          "insert into medio_de_reintegro (empresa_id, reintegro_id, numero, medio, importe) values ($1, $2, 1, 'QR', 1)",
          [empresa, id],
        );
        await dueno.query("commit");
      } catch (error) {
        await dueno.query("rollback");
        throw error;
      }
    };
    await crear(m.empresa, proveedor, m.persona);
    await rechaza(() => crear(m.empresa, proveedor, m.persona), /reintegro_de_proveedor_clave_uk/);
    // La misma clave en OTRA empresa es otro reintegro: la unicidad es por empresa.
    await crear(otra.empresa, await proveedorDeBase(dueno, otra), otra.persona);
  });

  it("el espejo es de una sola vez, del mismo reintegro y con sus mismos datos; no se anula una anulación", async () => {
    const id = await reintegroDeBase();
    await rechaza(() => espejo(id, { importe: "99.00" }), /espejo tiene que ser/);
    await rechaza(() => espejo(id, { fecha: "2026-10-11" }), /espejo tiene que ser/);
    await espejo(id);
    await rechaza(() => espejo(id), /reintegro_de_proveedor_anula_uk/);
    const [{ id: esp }] = (
      await dueno.query<{ id: string }>(
        "select id from reintegro_de_proveedor where anula_a = $1",
        [id],
      )
    ).rows as [{ id: string }];
    await rechaza(() => espejo(esp), /espejo tiene que ser/);
    // No se anula a sí mismo.
    await rechaza(
      () =>
        dueno.query(
          "insert into reintegro_de_proveedor (id, empresa_id, proveedor_id, fecha_de_cobro, importe, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por) select $1, $2, $3, '2026-10-10', 1, $4, $5, $1, 'x', $6",
          [randomUUID(), m.empresa, proveedor, claveDeCompra(), huellaAlAzar(), m.persona],
        ),
      /espejo_ck|anula_fkey/,
    );
  });

  it("las dos son de SOLO INSERCIÓN: ni UPDATE, ni DELETE, ni TRUNCATE (ni para el dueño); el rol de la aplicación solo lee y agrega, con RLS forzada", async () => {
    const id = await reintegroDeBase();
    for (const sql of [
      `update reintegro_de_proveedor set importe = 1 where id = '${id}'`,
      `delete from reintegro_de_proveedor where id = '${id}'`,
      `update medio_de_reintegro set importe = 1 where reintegro_id = '${id}'`,
      `delete from medio_de_reintegro where reintegro_id = '${id}'`,
      "truncate reintegro_de_proveedor cascade",
      "truncate medio_de_reintegro",
    ]) {
      await sinConfirmar(dueno, async () => {
        const r = await intentoDelDueno(dueno, sql);
        expect(r.ok, sql).toBe(false);
      });
    }
    expect(await cuantos("reintegro_de_proveedor", "id = $1", [id])).toBe(1);
    const tablas = "('reintegro_de_proveedor', 'medio_de_reintegro')";
    const privilegios = await dueno.query<{ tabla: string; p: string }>(
      `select table_name as tabla, privilege_type as p from information_schema.role_table_grants where grantee = 'pedernal_app' and table_name in ${tablas} order by 1, 2`,
    );
    expect(privilegios.rows.map((x) => x.p).every((p) => p === "SELECT")).toBe(true);
    expect(privilegios.rows).toHaveLength(2);
    const cambios = await dueno.query(
      `select 1 from information_schema.column_privileges where grantee = 'pedernal_app' and table_name in ${tablas} and privilege_type in ('UPDATE', 'DELETE')`,
    );
    expect(cambios.rowCount).toBe(0);
    for (const [tabla, columna, puede] of [
      ["reintegro_de_proveedor", "registrado_en", false],
      ["reintegro_de_proveedor", "moneda", false],
      ["reintegro_de_proveedor", "importe", true],
      ["reintegro_de_proveedor", "motivo", true],
      ["medio_de_reintegro", "medio", true],
    ] as const) {
      const r = await dueno.query<{ p: boolean }>(
        "select has_column_privilege('pedernal_app', $1, $2, 'INSERT') as p",
        [tabla, columna],
      );
      expect(r.rows[0]?.p, `${tabla}.${columna}`).toBe(puede);
    }
    const rls = await dueno.query<{ relname: string; rls: boolean; forzada: boolean }>(
      `select relname, relrowsecurity as rls, relforcerowsecurity as forzada from pg_class where relname in ${tablas} order by 1`,
    );
    expect(rls.rows).toHaveLength(2);
    expect(rls.rows.every((x) => x.rls && x.forzada)).toBe(true);
  });

  it("necesita 0034, 0092 y 0133 (sin ellas se NIEGA con un mensaje claro) y no pisa tablas que alguien creó a mano", async () => {
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8");
    const previas = (await readdir(CARPETA_DE_MIGRACIONES))
      .filter((n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < "0092_")
      .sort();
    const sin = await baseConMigraciones(b(), previas);
    try {
      await expect(sin.cliente.query(sql)).rejects.toThrow(/necesita 0034, 0092 y 0133/);
    } finally {
      await sin.cerrar();
    }
    await sinConfirmar(dueno, async () => {
      const r = await intentoDelDueno(dueno, sql);
      expect(r.ok ? "" : r.codigo).toBe("55000");
      expect(r.ok ? "" : r.mensaje).toMatch(/ya existe/);
    });
  });

  it("la reversión frena si hay filas (sin borrar nada) y sin ellas borra las dos tablas y sus funciones, se puede repetir, deja la fila del registro libre y no toca la función de 0133", async () => {
    const reversion = await REVERSION();
    const id = await reintegroDeBase();
    await sinConfirmar(dueno, async () => {
      const frena = await intentoDelDueno(dueno, reversion);
      expect(frena.ok ? "" : frena.codigo).toBe("55000");
    });
    expect(await cuantos("reintegro_de_proveedor", "id = $1", [id])).toBe(1);

    const limpia = await crearBaseAparte(b());
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query("begin");
      try {
        acepta(await intentoDelDueno(c, reversion));
        acepta(await intentoDelDueno(c, reversion));
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      const quedan = await c.query(
        "select 1 from pg_class where relname in ('reintegro_de_proveedor', 'medio_de_reintegro')",
      );
      expect(quedan.rowCount).toBe(0);
      const funciones = await c.query(
        "select 1 from pg_proc where proname in ('reintegro_de_proveedor_valido', 'medio_de_reintegro_en_la_transaccion_del_reintegro', 'reintegro_de_proveedor_verificar_medios')",
      );
      expect(funciones.rowCount).toBe(0);
      expect(
        (await c.query("select 1 from pg_proc where proname = 'pago_a_cuenta_hoy'")).rowCount,
      ).toBe(1);
      expect((await c.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount).toBe(
        0,
      );
      // …y se puede volver a aplicar.
      await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8"));
      expect(
        (await c.query("select 1 from pg_class where relname = 'reintegro_de_proveedor'")).rowCount,
      ).toBe(1);
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});

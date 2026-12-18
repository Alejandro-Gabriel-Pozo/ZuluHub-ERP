import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION,
  LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION,
  LARGO_MAXIMO_DEL_CERTIFICADO,
  LARGO_MAXIMO_DEL_REGIMEN,
} from "../../src/modulos/compras/dominio/retencion";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, crearMundo, intentoDelDueno, sinConfirmar, type Mundo } from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES, baseConMigraciones } from "./marcas-apoyo";

/**
 * Migración 0133 (Compras CP-2a): el pago a cuenta, sus medios, sus retenciones y los datos de sus certificados. Contra una base real, con SQL directo del dueño (los disparadores y las restricciones valen aun para él): la suma
 * de los medios es EXACTAMENTE lo transferido y hay caja si y solo si hay efectivo; la retención es mayor que cero, de un tipo de la lista y `OTRA` lleva descripción; las fechas no son futuras; el espejo es una sola vez, del mismo
 * pago; las versiones de datos se numeran sin saltos y no se agregan a una retención anulada; las cuatro son de SOLO INSERCIÓN; `archivo_id` no se puede escribir con el rol de la aplicación; la reversión frena con filas.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const ARCHIVO = "0133_pago_a_cuenta_y_retenciones.sql";
const REVERSION = () =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0133_revertir_pago_a_cuenta_y_retenciones.sql"),
    "utf8",
  );

describe.skipIf(base === null)("0133: pago a cuenta y retenciones", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let proveedor: string;
  let caja: string;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    proveedor = await proveedorDeBase(dueno, m);
    caja = (
      await dueno.query<{ id: string }>(
        "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, 'Caja') returning id",
        [m.empresa, m.sucursal],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  type Medio = Readonly<{ medio: string; importe: string }>;
  type Retencion = Readonly<{
    tipo?: string;
    descripcion?: string | null;
    importe?: string;
    fecha?: string | null;
    certificado?: string | null;
  }>;
  type Opciones = {
    importe?: string;
    medios?: readonly Medio[];
    caja?: string | null;
    retenciones?: readonly Retencion[];
    fecha?: string;
    proveedor?: string;
    empresa?: string;
    tipo?: string;
  };

  /** Un pago con sus medios y retenciones en UNA transacción; lanza lo que rechace la base (al insertar o al confirmar). Devuelve el id del pago. */
  const pagoDeBase = async (o: Opciones = {}): Promise<string> => {
    const id = randomUUID();
    const empresa = o.empresa ?? m.empresa;
    const medios = o.medios ?? [{ medio: "TRANSFERENCIA", importe: o.importe ?? "100.00" }];
    await dueno.query("begin");
    try {
      await dueno.query(
        `insert into pago_a_proveedor (id, empresa_id, proveedor_id, tipo, fecha_de_pago, importe, caja_id, motivo_de_caja, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          id,
          empresa,
          o.proveedor ?? proveedor,
          o.tipo ?? "PAGO",
          o.fecha ?? "2026-10-10",
          o.importe ?? "100.00",
          o.caja ?? null,
          o.caja === undefined || o.caja === null ? null : "Pago en efectivo",
          claveDeCompra(),
          huellaAlAzar(),
          m.persona,
        ],
      );
      let n = 1;
      for (const x of medios) {
        await dueno.query(
          "insert into medio_de_pago_a_proveedor (empresa_id, pago_id, numero, medio, importe) values ($1, $2, $3, $4, $5)",
          [empresa, id, n++, x.medio, x.importe],
        );
      }
      let r = 1;
      for (const x of o.retenciones ?? []) {
        await dueno.query(
          `insert into retencion_de_pago (empresa_id, pago_id, numero, tipo, descripcion, importe, numero_de_certificado, fecha_del_certificado, registrado_por)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            empresa,
            id,
            r++,
            x.tipo ?? "GANANCIAS",
            x.descripcion ?? null,
            x.importe ?? "10.00",
            x.certificado ?? null,
            x.fecha ?? null,
            m.persona,
          ],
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
    pago: string,
    o: { importe?: string; tipo?: string; motivo?: string | null } = {},
  ) =>
    dueno.query(
      `insert into pago_a_proveedor (empresa_id, proveedor_id, tipo, fecha_de_pago, importe, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
       values ($1, $2, $3, '2026-10-10', $4, $5, $6, $7, $8, $9)`,
      [
        m.empresa,
        proveedor,
        o.tipo ?? "PAGO",
        o.importe ?? "100.00",
        claveDeCompra(),
        huellaAlAzar(),
        pago,
        o.motivo === undefined ? "Se pagó mal" : o.motivo,
        m.persona,
      ],
    );

  it("un pago con medios que suman lo transferido, con una retención, se guarda; el efectivo exige caja y la caja exige efectivo", async () => {
    const id = await pagoDeBase({
      importe: "90.00",
      medios: [{ medio: "TRANSFERENCIA", importe: "90.00" }],
      retenciones: [{ importe: "10.00" }],
    });
    expect(await cuantos("retencion_de_pago", "pago_id = $1", [id])).toBe(1);
    await pagoDeBase({
      importe: "100.00",
      caja,
      medios: [
        { medio: "EFECTIVO", importe: "60.00" },
        { medio: "QR", importe: "40.00" },
      ],
    });
    await rechaza(
      () =>
        pagoDeBase({
          importe: "100.00",
          caja: null,
          medios: [{ medio: "EFECTIVO", importe: "100.00" }],
        }),
      /caja si y solo si/,
    );
    await rechaza(
      () => pagoDeBase({ importe: "100.00", caja, medios: [{ medio: "QR", importe: "100.00" }] }),
      /caja si y solo si/,
    );
  });

  it("la suma de los medios no puede ser distinta de lo transferido, ni haber un pago sin medios, ni repetir un medio, ni pasar de seis", async () => {
    await rechaza(
      () => pagoDeBase({ importe: "100.00", medios: [{ medio: "QR", importe: "99.99" }] }),
      /suma de los medios/,
    );
    await rechaza(
      () => pagoDeBase({ importe: "100.00", medios: [{ medio: "QR", importe: "100.01" }] }),
      /suma de los medios/,
    );
    await rechaza(() => pagoDeBase({ importe: "100.00", medios: [] }), /suma de los medios/);
    await rechaza(
      () =>
        pagoDeBase({
          importe: "100.00",
          medios: [
            { medio: "QR", importe: "50.00" },
            { medio: "QR", importe: "50.00" },
          ],
        }),
      /uno_por_medio/,
    );
    await rechaza(
      () =>
        pagoDeBase({
          importe: "100.00",
          medios: [
            { medio: "QR", importe: "0.00" },
            { medio: "OTRO", importe: "100.00" },
          ],
        }),
      /importe_ck/,
    );
    await rechaza(
      () => pagoDeBase({ importe: "100.00", medios: [{ medio: "BITCOIN", importe: "100.00" }] }),
      /medio_ck/,
    );
  });

  it("los medios solo entran en la transacción de su pago (no a un pago ya confirmado) y nunca a un espejo", async () => {
    const id = await pagoDeBase();
    await rechaza(
      () =>
        dueno.query(
          "insert into medio_de_pago_a_proveedor (empresa_id, pago_id, numero, medio, importe) values ($1, $2, 2, 'QR', 1)",
          [m.empresa, id],
        ),
      /transacción de su pago/,
    );
    await espejo(id);
    const [{ id: esp }] = (
      await dueno.query<{ id: string }>("select id from pago_a_proveedor where anula_a = $1", [id])
    ).rows as [{ id: string }];
    await rechaza(
      () =>
        dueno.query(
          "insert into medio_de_pago_a_proveedor (empresa_id, pago_id, numero, medio, importe) values ($1, $2, 1, 'QR', 100)",
          [m.empresa, esp],
        ),
      /transacción de su pago/,
    );
  });

  it("el importe es mayor que cero y no pasa el tope del libro; la moneda es pesos; la fecha no es futura (la del certificado tampoco)", async () => {
    await rechaza(
      () => pagoDeBase({ importe: "0.00", medios: [{ medio: "QR", importe: "0.00" }] }),
      /pago_a_proveedor_importe_ck|importe_ck/,
    );
    await rechaza(
      () =>
        pagoDeBase({
          importe: "1000000000.00",
          medios: [{ medio: "QR", importe: "1000000000.00" }],
        }),
      /pago_a_proveedor_importe_ck/,
    );
    await pagoDeBase({
      importe: "999999999.99",
      medios: [{ medio: "QR", importe: "999999999.99" }],
    });
    await rechaza(() => pagoDeBase({ fecha: "2099-01-01" }), /fecha del pago no puede ser futura/);
    await rechaza(
      () => pagoDeBase({ retenciones: [{ fecha: "2099-01-01" }] }),
      /fecha del certificado no puede ser futura/,
    );
    await pagoDeBase({ retenciones: [{ fecha: "2026-10-09", certificado: "0001-00000001" }] });
  });

  it("un pago es de un proveedor de la empresa (rol PROVEEDOR): una parte sin ese rol o la de otra empresa se rechazan", async () => {
    const sinRol = randomUUID();
    await dueno.query(
      "insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, creado_por) values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Cliente', $3)",
      [sinRol, m.empresa, m.persona],
    );
    await rechaza(() => pagoDeBase({ proveedor: sinRol }), /es de un proveedor/);
    const ajeno = await proveedorDeBase(dueno, otra);
    await rechaza(() => pagoDeBase({ proveedor: ajeno }), /proveedor_fkey/);
  });

  it("la retención: importe mayor que cero, tipo de la lista y `OTRA` con descripción (las demás sin ella); los datos opcionales respetan sus topes", async () => {
    await rechaza(
      () => pagoDeBase({ retenciones: [{ importe: "0.00" }] }),
      /retencion_de_pago_importe_ck/,
    );
    await rechaza(
      () => pagoDeBase({ retenciones: [{ tipo: "OTRO" }] }),
      /retencion_de_pago_tipo_ck/,
    );
    await rechaza(
      () => pagoDeBase({ retenciones: [{ tipo: "OTRA" }] }),
      /retencion_de_pago_otra_ck/,
    );
    await rechaza(
      () => pagoDeBase({ retenciones: [{ tipo: "IVA", descripcion: "Sobra" }] }),
      /retencion_de_pago_otra_ck/,
    );
    await pagoDeBase({
      retenciones: [
        { tipo: "OTRA", descripcion: "Municipal" },
        { tipo: "SUSS" },
        { tipo: "INGRESOS_BRUTOS" },
      ],
    });
    for (const [columna, valor, patron] of [
      ["alicuota", "100.01", /alicuota_ck/],
      ["alicuota", "-1", /alicuota_ck/],
      ["base", "-0.01", /base_ck/],
      ["base", "1000000000", /base_ck/],
    ] as const) {
      await rechaza(async () => {
        const nuevo = randomUUID();
        await dueno.query("begin");
        try {
          await dueno.query(
            `insert into pago_a_proveedor (id, empresa_id, proveedor_id, tipo, fecha_de_pago, importe, clave_idempotencia, huella, registrado_por) values ($1, $2, $3, 'PAGO', '2026-10-10', 10, $4, $5, $6)`,
            [nuevo, m.empresa, proveedor, claveDeCompra(), huellaAlAzar(), m.persona],
          );
          await dueno.query(
            "insert into medio_de_pago_a_proveedor (empresa_id, pago_id, numero, medio, importe) values ($1, $2, 1, 'QR', 10)",
            [m.empresa, nuevo],
          );
          await dueno.query(
            `insert into retencion_de_pago (empresa_id, pago_id, numero, tipo, importe, ${columna}, registrado_por) values ($1, $2, 1, 'IVA', 5, $3, $4)`,
            [m.empresa, nuevo, valor, m.persona],
          );
          await dueno.query("commit");
        } catch (error) {
          await dueno.query("rollback");
          throw error;
        }
      }, patron);
    }
    const id = await pagoDeBase();
    // Una retención nueva no entra a un pago ya confirmado (ni se agrega después).
    await rechaza(
      () =>
        dueno.query(
          "insert into retencion_de_pago (empresa_id, pago_id, numero, tipo, importe, registrado_por) values ($1, $2, 1, 'IVA', 5, $3)",
          [m.empresa, id, m.persona],
        ),
      /transacción de su pago/,
    );
  });

  it("el espejo es de una sola vez, del mismo pago y con sus mismos datos; no se anula una anulación; lleva motivo y no lleva caja", async () => {
    const id = await pagoDeBase();
    await rechaza(() => espejo(id, { importe: "99.00" }), /espejo tiene que ser/);
    await rechaza(() => espejo(id, { tipo: "ANTICIPO" }), /espejo tiene que ser/);
    await rechaza(() => espejo(id, { motivo: null }), /espejo_ck/);
    await espejo(id);
    await rechaza(() => espejo(id), /pago_a_proveedor_anula_uk/);
    const [{ id: esp }] = (
      await dueno.query<{ id: string }>("select id from pago_a_proveedor where anula_a = $1", [id])
    ).rows as [{ id: string }];
    await rechaza(() => espejo(esp), /espejo tiene que ser/);
    await rechaza(
      () =>
        dueno.query(
          `insert into pago_a_proveedor (empresa_id, proveedor_id, tipo, fecha_de_pago, importe, caja_id, motivo_de_caja, clave_idempotencia, huella, anula_a, motivo_de_anulacion, registrado_por)
           values ($1, $2, 'PAGO', '2026-10-10', 100, $3, 'x', $4, $5, $6, 'Motivo', $7)`,
          [m.empresa, proveedor, caja, claveDeCompra(), huellaAlAzar(), pagoDe(id), m.persona],
        ),
      /caja_ck|anula_uk/,
    );
  });
  const pagoDe = (id: string) => id;

  it("el espejo de una retención es de una retención original del mismo pago, con su mismo tipo, importe y número, y una sola vez", async () => {
    const id = await pagoDeBase({ retenciones: [{ tipo: "IVA", importe: "7.00" }] });
    const [{ id: ret }] = (
      await dueno.query<{ id: string }>("select id from retencion_de_pago where pago_id = $1", [id])
    ).rows as [{ id: string }];
    const insertar = (o: { tipo?: string; importe?: string; numero?: number } = {}) =>
      dueno.query(
        `insert into retencion_de_pago (empresa_id, pago_id, numero, tipo, importe, anula_a, motivo_de_anulacion, registrado_por) values ($1, $2, $3, $4, $5, $6, 'Se anula', $7)`,
        [m.empresa, id, o.numero ?? 1, o.tipo ?? "IVA", o.importe ?? "7.00", ret, m.persona],
      );
    await rechaza(() => insertar({ importe: "8.00" }), /retención original/);
    await rechaza(() => insertar({ tipo: "SUSS" }), /retención original/);
    await rechaza(() => insertar({ numero: 2 }), /retención original/);
    await insertar();
    await rechaza(() => insertar(), /retencion_de_pago_anula_uk|numero_uk/);
  });

  it("los datos del certificado: versiones numeradas sin saltos, con fecha no futura, clave única y solo de una retención vigente", async () => {
    const id = await pagoDeBase({ retenciones: [{ tipo: "IVA" }] });
    const [{ id: ret }] = (
      await dueno.query<{ id: string }>("select id from retencion_de_pago where pago_id = $1", [id])
    ).rows as [{ id: string }];
    const version = (
      numero: number,
      o: { fecha?: string | null; clave?: string; certificado?: string | null } = {},
    ) =>
      dueno.query(
        `insert into dato_de_retencion (empresa_id, retencion_id, numero, numero_de_certificado, fecha_del_certificado, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          m.empresa,
          ret,
          numero,
          o.certificado ?? "0001-00000009",
          o.fecha ?? null,
          o.clave ?? claveDeCompra(),
          huellaAlAzar(),
          m.persona,
        ],
      );
    await rechaza(() => version(2), /número siguiente/);
    await version(1);
    await rechaza(() => version(1), /número siguiente|dato_de_retencion_pkey/);
    await rechaza(() => version(3), /número siguiente/);
    await rechaza(
      () => version(2, { fecha: "2099-01-01" }),
      /fecha del certificado no puede ser futura/,
    );
    const clave = claveDeCompra();
    await version(2, { clave });
    await rechaza(() => version(3, { clave }), /dato_de_retencion_clave_uk/);
    // Una retención anulada no se completa (ni la de un pago anulado).
    await dueno.query(
      `insert into retencion_de_pago (empresa_id, pago_id, numero, tipo, importe, anula_a, motivo_de_anulacion, registrado_por) values ($1, $2, 1, 'IVA', 10, $3, 'Se anula', $4)`,
      [m.empresa, id, ret, m.persona],
    );
    await rechaza(() => version(3), /retención anulada/);
    const otroPago = await pagoDeBase({ retenciones: [{ tipo: "SUSS" }] });
    const [{ id: ret2 }] = (
      await dueno.query<{ id: string }>("select id from retencion_de_pago where pago_id = $1", [
        otroPago,
      ])
    ).rows as [{ id: string }];
    await espejo(otroPago);
    await rechaza(
      () =>
        dueno.query(
          `insert into dato_de_retencion (empresa_id, retencion_id, numero, referencia, clave_idempotencia, huella, registrado_por) values ($1, $2, 1, 'x', $3, $4, $5)`,
          [m.empresa, ret2, claveDeCompra(), huellaAlAzar(), m.persona],
        ),
      /retención anulada/,
    );
  });

  it("las cuatro son de SOLO INSERCIÓN: ni UPDATE, ni DELETE, ni TRUNCATE (ni para el dueño); el rol de la aplicación solo lee y agrega, y `archivo_id` no se puede escribir", async () => {
    const id = await pagoDeBase({ retenciones: [{ tipo: "IVA" }] });
    for (const sql of [
      `update pago_a_proveedor set importe = 1 where id = '${id}'`,
      `delete from pago_a_proveedor where id = '${id}'`,
      `update medio_de_pago_a_proveedor set importe = 1 where pago_id = '${id}'`,
      `delete from medio_de_pago_a_proveedor where pago_id = '${id}'`,
      `update retencion_de_pago set importe = 1 where pago_id = '${id}'`,
      `delete from retencion_de_pago where pago_id = '${id}'`,
      `update retencion_de_pago set archivo_id = gen_random_uuid() where pago_id = '${id}'`,
      "update dato_de_retencion set referencia = 'x'",
      "delete from dato_de_retencion",
      "truncate pago_a_proveedor cascade",
      "truncate medio_de_pago_a_proveedor",
      "truncate retencion_de_pago",
      "truncate dato_de_retencion",
    ]) {
      await sinConfirmar(dueno, async () => {
        const r = await intentoDelDueno(dueno, sql);
        expect(r.ok, sql).toBe(false);
      });
    }
    expect(await cuantos("pago_a_proveedor", "id = $1", [id])).toBe(1);
    const tablas =
      "('pago_a_proveedor', 'medio_de_pago_a_proveedor', 'retencion_de_pago', 'dato_de_retencion')";
    const privilegios = await dueno.query<{ tabla: string; p: string }>(
      `select table_name as tabla, privilege_type as p from information_schema.role_table_grants where grantee = 'pedernal_app' and table_name in ${tablas} order by 1, 2`,
    );
    expect(privilegios.rows.map((x) => x.p).every((p) => p === "SELECT")).toBe(true);
    expect(privilegios.rows).toHaveLength(4);
    const cambios = await dueno.query(
      `select 1 from information_schema.column_privileges where grantee = 'pedernal_app' and table_name in ${tablas} and privilege_type in ('UPDATE', 'DELETE')`,
    );
    expect(cambios.rowCount).toBe(0);
    for (const [tabla, columna, puede] of [
      ["retencion_de_pago", "archivo_id", false],
      ["retencion_de_pago", "registrado_en", false],
      ["pago_a_proveedor", "registrado_en", false],
      ["pago_a_proveedor", "importe", true],
      ["retencion_de_pago", "numero_de_certificado", true],
      ["dato_de_retencion", "referencia", true],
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
    expect(rls.rows).toHaveLength(4);
    expect(rls.rows.every((x) => x.rls && x.forzada)).toBe(true);
    // `archivo_id` no tiene clave foránea (nace cerrado, sin destino todavía).
    const fk = await dueno.query(
      "select 1 from pg_constraint where conrelid = 'retencion_de_pago'::regclass and contype = 'f' and conkey @> array[(select attnum from pg_attribute where attrelid = 'retencion_de_pago'::regclass and attname = 'archivo_id')]",
    );
    expect(fk.rowCount).toBe(0);
  });

  it("los largos máximos de los datos del certificado en la base son los del dominio (una regla, un lugar)", async () => {
    const esperados: [string, string, number][] = [
      ["retencion_de_pago", "descripcion", LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION],
      ["retencion_de_pago", "numero_de_certificado", LARGO_MAXIMO_DEL_CERTIFICADO],
      ["retencion_de_pago", "regimen_o_codigo", LARGO_MAXIMO_DEL_REGIMEN],
      ["retencion_de_pago", "referencia", LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION],
      ["dato_de_retencion", "numero_de_certificado", LARGO_MAXIMO_DEL_CERTIFICADO],
      ["dato_de_retencion", "regimen_o_codigo", LARGO_MAXIMO_DEL_REGIMEN],
      ["dato_de_retencion", "referencia", LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION],
    ];
    for (const [tabla, columna, largo] of esperados) {
      const r = await dueno.query<{ def: string }>(
        `select pg_get_constraintdef(c.oid) as def from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
          where c.conrelid = $1::regclass and c.contype = 'c' and a.attname = $2`,
        [tabla, columna],
      );
      expect(
        r.rows.some((x) => x.def.includes(`texto_de_catalogo_valido(${columna}, ${largo})`)),
        `${tabla}.${columna} = ${largo}`,
      ).toBe(true);
    }
  });

  it("necesita 0092 y 0103 (sin ellas se NIEGA con un mensaje claro) y no pisa tablas que alguien creó a mano", async () => {
    const sql = await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8");
    const previas = (await readdir(CARPETA_DE_MIGRACIONES))
      .filter((n) => /^\d{4}_[a-z0-9_]+\.sql$/.test(n) && n < "0092_")
      .sort();
    const sin = await baseConMigraciones(b(), previas);
    try {
      await expect(sin.cliente.query(sql)).rejects.toThrow(/necesita 0027, 0034, 0092 y 0103/);
    } finally {
      await sin.cerrar();
    }
    await sinConfirmar(dueno, async () => {
      const r = await intentoDelDueno(dueno, sql);
      expect(r.ok ? "" : r.codigo).toBe("55000");
      expect(r.ok ? "" : r.mensaje).toMatch(/ya existe/);
    });
  });

  it("la reversión frena si hay filas (sin borrar nada) y sin ellas borra las cuatro tablas, se puede repetir y deja la fila del registro libre", async () => {
    const reversion = await REVERSION();
    const id = await pagoDeBase({ retenciones: [{ tipo: "IVA" }] });
    await sinConfirmar(dueno, async () => {
      const frena = await intentoDelDueno(dueno, reversion);
      expect(frena.ok ? "" : frena.codigo).toBe("55000");
    });
    expect(await cuantos("pago_a_proveedor", "id = $1", [id])).toBe(1);

    const limpia = await crearBaseAparte(b());
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query("begin");
      try {
        // Los pedidos de pago (0196) apuntan a los adjuntos (0195) y estos a los pagos: se bajan antes.
        acepta(
          await intentoDelDueno(
            c,
            await readFile(
              join(CARPETA_DE_MIGRACIONES, "reversiones", "0196_revertir_pedidos_de_pago.sql"),
              "utf8",
            ),
          ),
        );
        acepta(
          await intentoDelDueno(
            c,
            await readFile(
              join(CARPETA_DE_MIGRACIONES, "reversiones", "0195_revertir_adjuntos_de_compras.sql"),
              "utf8",
            ),
          ),
        );
        acepta(await intentoDelDueno(c, reversion));
        acepta(await intentoDelDueno(c, reversion));
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      const quedan = await c.query(
        "select 1 from pg_class where relname in ('pago_a_proveedor', 'medio_de_pago_a_proveedor', 'retencion_de_pago', 'dato_de_retencion')",
      );
      expect(quedan.rowCount).toBe(0);
      const funciones = await c.query(
        "select 1 from pg_proc where proname in ('pago_a_cuenta_hoy', 'pago_a_proveedor_valido', 'retencion_de_pago_valida', 'dato_de_retencion_valido', 'pago_a_proveedor_verificar_medios', 'medio_de_pago_a_proveedor_en_la_transaccion_del_pago')",
      );
      expect(funciones.rowCount).toBe(0);
      expect((await c.query("select 1 from migracion where nombre = $1", [ARCHIVO])).rowCount).toBe(
        0,
      );
      // …y se puede volver a aplicar.
      await c.query(await readFile(join(CARPETA_DE_MIGRACIONES, ARCHIVO), "utf8"));
      expect(
        (await c.query("select 1 from pg_class where relname = 'pago_a_proveedor'")).rowCount,
      ).toBe(1);
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, denegado, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { esperarBloqueo, type Intento, type SesionDePrueba } from "./sesiones";
import { nombreUnico } from "./unicos";

/**
 * Migración 0442 (tarifa de turnos). Previene: dos tarifas de turnos en una sucursal (también pedidas a la vez), precios de noche mezclados con precios de turno, una noche sin tipo de habitación al
 * volverse opcional la columna, ver o cargar la tarifa de otra empresa, y una reversión que descarta datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-12-14T12:00:00Z";
const REVERSION = "reversiones/0442_revertir_precio_de_turno_en_tarifas.sql";
const MIGRACION = "0442_precio_de_turno_en_tarifas.sql";

describe.skipIf(base === null)("migración 0442: tarifa de turnos (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let corte: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    corte = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Corte") });
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const restriccion = (r: Intento) => (r.ok ? "aceptado" : r.restriccion);
  const sucursalNueva = async (): Promise<string> =>
    (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Sucursal")],
      )
    ).rows[0]?.id as string;

  const tarifa = (
    s: SesionDePrueba,
    sucursal: string,
    unidad = "UNIDAD_TURNO",
    id: string = randomUUID(),
  ): Promise<Intento> =>
    s.intentar(
      `insert into tarifa (id, empresa_id, sucursal_id, nombre, unidad_de_cobro, redondeo, creada_en, creada_por)
       values ($1, $2, $3, $4, $5, 100, $6, $7)`,
      [id, m.empresa, sucursal, nombreUnico("Turnos"), unidad, AHORA, m.persona],
    );
  const concepto = (s: SesionDePrueba, sucursal: string, t: string, cobro: string) =>
    s.intentar(
      `insert into concepto_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, producto_id, rol, cobro, incluido, cargado_en, cargado_por)
       values ($1, $2, $3, $4, $5, 'BASE', $6, false, $7, $8)`,
      [randomUUID(), m.empresa, sucursal, t, corte, cobro, AHORA, m.persona],
    );
  const periodo = async (s: SesionDePrueba, sucursal: string, t: string): Promise<string> => {
    const id = randomUUID();
    acepta(
      await s.intentar(
        `insert into periodo_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, noches, cargado_en, cargado_por)
         values ($1, $2, $3, $4, daterange('2027-01-01', '2027-02-01', '[)'), $5, $6)`,
        [id, m.empresa, sucursal, t, AHORA, m.persona],
      ),
    );
    return id;
  };
  const valor = (
    s: SesionDePrueba,
    sucursal: string,
    t: string,
    p: string,
    clave: string,
    categoria: string | null = null,
    importe: string | null = "5000.00",
  ) =>
    s.intentar(
      `insert into valor_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, categoria_id, producto_id, clave_de_ocupacion, adultos, importe, cargado_por)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        randomUUID(),
        m.empresa,
        sucursal,
        t,
        p,
        categoria,
        corte,
        clave,
        clave === "ADULTOS" ? 2 : null,
        importe,
        m.persona,
      ],
    );
  const regla = (
    s: SesionDePrueba,
    sucursal: string,
    t: string,
    p: string,
    clave: string | null,
    tipo: string,
  ) =>
    s.intentar(
      `insert into regla_de_tarifa (id, empresa_id, sucursal_id, tarifa_id, periodo_id, cuando, dia_de_semana, producto_id, clave_de_ocupacion, tipo_de_regla, valor, cargada_por)
       values ($1, $2, $3, $4, $5, 'DIA_DE_SEMANA', $6, $7, $8, $9, 20, $10)`,
      [
        randomUUID(),
        m.empresa,
        sucursal,
        t,
        p,
        tipo === "REEMPLAZO" ? 7 : 6,
        corte,
        clave,
        tipo,
        m.persona,
      ],
    );
  /** Una tarifa con su concepto y un período; queda sin confirmar. */
  const armada = async (s: SesionDePrueba, unidad: string, cobro: string) => {
    const sucursal = await sucursalNueva();
    const t = randomUUID();
    acepta(await tarifa(s, sucursal, unidad, t));
    acepta(await concepto(s, sucursal, t, cobro));
    return { sucursal, t, p: await periodo(s, sucursal, t) };
  };

  it("una tarifa de turnos carga concepto, período, precio sin tipo de habitación, regla y reemplazo, y confirma", async () => {
    await conAppDe(propia.base, m, async (s) => {
      const a = await armada(s, "UNIDAD_TURNO", "POR_TURNO");
      acepta(await valor(s, a.sucursal, a.t, a.p, "TURNO"));
      acepta(await regla(s, a.sucursal, a.t, a.p, null, "PORCENTAJE"));
      acepta(await regla(s, a.sucursal, a.t, a.p, "TURNO", "REEMPLAZO"));
      expect((await s.confirmar()).ok).toBe(true);
    });
  });

  it("no se mezclan noches y turnos, ni en cobros ni en claves, y una noche sigue exigiendo tipo de habitación", async () => {
    await conAppDe(propia.base, m, async (s) => {
      const turno = await armada(s, "UNIDAD_TURNO", "POR_PERSONA");
      const noche = await armada(s, "UNIDAD_NOCHE", "POR_CANTIDAD_DE_ADULTOS");
      expect(restriccion(await concepto(s, turno.sucursal, turno.t, "POR_MENOR"))).toBe(
        "concepto_cobro_de_la_unidad",
      );
      expect(restriccion(await concepto(s, noche.sucursal, noche.t, "POR_TURNO"))).toBe(
        "concepto_cobro_de_la_unidad",
      );
      expect(
        restriccion(await valor(s, turno.sucursal, turno.t, turno.p, "ADULTOS", null, null)),
      ).toBe("valor_clave_de_la_unidad");
      expect(
        restriccion(await valor(s, noche.sucursal, noche.t, noche.p, "TURNO", null, null)),
      ).toBe("valor_clave_de_la_unidad");
      expect(restriccion(await valor(s, noche.sucursal, noche.t, noche.p, "ADULTOS"))).toBe(
        "valor_clave_ck",
      );
      expect(
        restriccion(await regla(s, noche.sucursal, noche.t, noche.p, "TURNO", "PORCENTAJE")),
      ).toBe("regla_clave_de_la_unidad");
      expect(
        restriccion(await regla(s, turno.sucursal, turno.t, turno.p, "ADULTOS", "PORCENTAJE")),
      ).toBe("regla_clave_de_la_unidad");
      expect(restriccion(await regla(s, noche.sucursal, noche.t, noche.p, null, "REEMPLAZO"))).toBe(
        "regla_tipo_ck",
      );
    });
  });

  it("una sola tarifa de turnos por sucursal, el mismo alta repetida no duplica y de noche puede haber varias", async () => {
    await conAppDe(propia.base, m, async (s) => {
      const sucursal = await sucursalNueva();
      const id = randomUUID();
      acepta(await tarifa(s, sucursal, "UNIDAD_TURNO", id));
      expect(restriccion(await tarifa(s, sucursal, "UNIDAD_TURNO", id))).not.toBe("aceptado");
      expect(restriccion(await tarifa(s, sucursal))).toBe("tarifa_de_turnos_uk");
      acepta(await tarifa(s, sucursal, "UNIDAD_NOCHE"));
      acepta(await tarifa(s, sucursal, "UNIDAD_NOCHE"));
      acepta(await tarifa(s, await sucursalNueva()));
    });
  });

  it("concurrencia: dos altas de la tarifa de turnos a la vez, entra una sola", async () => {
    const sucursal = await sucursalNueva();
    await conAppDe(propia.base, m, async (s1) => {
      await conAppDe(propia.base, m, async (s2) => {
        const t = randomUUID();
        acepta(await tarifa(s1, sucursal, "UNIDAD_TURNO", t));
        acepta(await concepto(s1, sucursal, t, "POR_TURNO"));
        const segunda = tarifa(s2, sucursal);
        expect(await esperarBloqueo(dueno, s2.pid)).toBe(true);
        expect((await s1.confirmar()).ok).toBe(true);
        expect(restriccion(await segunda)).toBe("tarifa_de_turnos_uk");
      });
    });
  });

  it("otra empresa no la ve ni carga en ella; la app no borra; la RLS sigue forzada", async () => {
    const sucursal = await sucursalNueva();
    const t = randomUUID();
    await conAppDe(propia.base, m, async (s) => {
      acepta(await tarifa(s, sucursal, "UNIDAD_TURNO", t));
      acepta(await concepto(s, sucursal, t, "POR_TURNO"));
      expect((await s.confirmar()).ok).toBe(true);
    });
    await conAppDe(propia.base, otra, async (s) => {
      const visto = await s.intentar("select id from tarifa where id = $1", [t]);
      expect(visto.ok && visto.filas).toBe(0);
      expect(restriccion(await tarifa(s, sucursal))).not.toBe("aceptado");
      expect(restriccion(await concepto(s, sucursal, t, "POR_TURNO"))).not.toBe("aceptado");
    });
    await conAppDe(propia.base, m, async (s) => {
      denegado(await s.intentar("delete from tarifa where id = $1", [t]));
      denegado(await s.intentar("delete from concepto_de_tarifa where tarifa_id = $1", [t]));
    });
    const { rows } = await dueno.query<{ forzada: boolean }>(
      "select relforcerowsecurity and relrowsecurity as forzada from pg_class where relname = any($1)",
      [["tarifa", "concepto_de_tarifa", "valor_de_tarifa", "regla_de_tarifa"]],
    );
    expect(rows.map((r) => r.forzada)).toEqual([true, true, true, true]);
  });

  it("la tarifa de turnos no se comparte entre sucursales", async () => {
    const sucursal = await sucursalNueva();
    const t = randomUUID();
    await conAppDe(propia.base, m, async (s) => {
      acepta(await tarifa(s, sucursal, "UNIDAD_TURNO", t));
      acepta(await concepto(s, sucursal, t, "POR_TURNO"));
      expect((await s.confirmar()).ok).toBe(true);
    });
    const compartida = randomUUID();
    // La aplicación sí puede escribir `compartida_id` (0237): el CHECK la frena también en el UPDATE.
    const deLaApp = randomUUID();
    await conAppDe(propia.base, m, async (s) => {
      acepta(
        await s.intentar(
          "insert into tarifa_compartida (id, empresa_id, creada_en, creada_por) values ($1, $2, $3, $4)",
          [deLaApp, m.empresa, AHORA, m.persona],
        ),
      );
      expect(
        restriccion(
          await s.intentar("update tarifa set compartida_id = $1 where id = $2", [deLaApp, t]),
        ),
      ).toBe("tarifa_turnos_sin_compartir_ck");
    });
    await dueno.query("begin");
    try {
      await dueno.query("set local session_replication_role = replica");
      await dueno.query(
        "insert into tarifa_compartida (id, empresa_id, creada_en, creada_por) values ($1, $2, $3, $4)",
        [compartida, m.empresa, AHORA, m.persona],
      );
      await expect(
        dueno.query("update tarifa set compartida_id = $1 where id = $2", [compartida, t]),
      ).rejects.toMatchObject({ constraint: "tarifa_turnos_sin_compartir_ck" });
    } finally {
      await dueno.query("rollback");
    }
  });

  it("la reversión frena con una tarifa de turnos; sin ninguna, revierte y se vuelve a aplicar", async () => {
    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
    // La base de este archivo ya tiene tarifas de turnos de los casos anteriores.
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    await dueno.query("rollback");

    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    const foto = async () =>
      (
        await c.query<{ foto: string }>(
          `select (select string_agg(conname || pg_get_constraintdef(oid), ';' order by conname) from pg_constraint
                    where conrelid in ('tarifa'::regclass, 'concepto_de_tarifa'::regclass, 'valor_de_tarifa'::regclass, 'regla_de_tarifa'::regclass))
              || (select string_agg(prosrc, ';' order by proname) from pg_proc where proname in ('valor_validar_alta', 'regla_validar_alta'))
              || (select attnotnull::text from pg_attribute where attrelid = 'valor_de_tarifa'::regclass and attname = 'categoria_id') as foto`,
        )
      ).rows[0]?.foto as string;
    try {
      const con = await foto();
      await c.query(reversion);
      const sin = await foto();
      expect(sin).not.toBe(con);
      expect(sin.endsWith("true")).toBe(true);
      await c.query(migracion);
      expect(await foto()).toBe(con);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});

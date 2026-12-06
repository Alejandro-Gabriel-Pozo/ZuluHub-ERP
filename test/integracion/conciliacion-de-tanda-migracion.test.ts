import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { montarProduccion, type MontajeDeProduccion } from "./produccion-apoyo";
import { nuevoId, valorDe } from "./stock-casos-apoyo";

/**
 * La migración 0145 (PRO-1 «Conciliar al reponer»: la tabla `conciliacion_de_tanda`) contra una base real. Solo AGREGA una tabla de solo inserción; sus restricciones dicen lo mismo que el caso de uso («No sé» no inventa
 * un número ni una diferencia, lo contado trae su diferencia exacta, un excedente sin movimiento queda pendiente, la fila dice lo mismo que su orden); la aplicación solo lee e inserta; y la reversión FRENA si hay filas
 * (se perderían respuestas de conteo) y, sin filas, borra la tabla y su función y se puede volver a aplicar. Previene: una tabla que se pueda editar o borrar, una fila incoherente, o una reversión que se lleve datos.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const NOMBRE = "0145_conciliacion_de_tanda.sql";
const REVERSION = "reversiones/0145_revertir_conciliacion_de_tanda.sql";
const TABLA = "conciliacion_de_tanda";

describe.skipIf(base === null)("0145 conciliación de tanda contra una base real", () => {
  let c: MontajeDeProduccion;
  /** El rol dueño de la base del montaje (la misma conexión: BEGIN, ROLLBACK y el resto comparten transacción). */
  const dueno = {
    query: async <T extends Record<string, unknown> = Record<string, unknown>>(
      texto: string,
      parametros: unknown[] = [],
    ) => {
      const rows = await c.filas<T>(texto, parametros);
      return { rows, rowCount: rows.length };
    },
  };
  let sql: { migracion: string; reversion: string };

  beforeAll(async () => {
    if (base === null) return;
    c = await montarProduccion(base);
    sql = {
      migracion: await readFile(join(CARPETA_DE_MIGRACIONES, NOMBRE), "utf8"),
      reversion: await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8"),
    };
  });
  afterAll(async () => {
    if (base === null) return;
    await c.cerrar();
  });

  /** Una panadería con una orden abierta SIN conciliación (el primer saldo es cero: no se pregunta) y lo necesario para insertar filas a mano. */
  const conOrden = async () => {
    const esc = await c.escenario();
    const p = await c.panaderia(esc);
    await c.comprar(esc, p.origen, p.harina.producto, "100", "1000");
    await c.comprar(esc, p.origen, p.manteca.producto, "50", "9000");
    const r = valorDe(
      await c.produccion.abrirOrden(esc.operador, {
        id: nuevoId(),
        productoId: p.masa.producto,
        cantidad: "16",
        unidadId: "KILOGRAMO",
        depositoId: p.origen,
        depositoDestinoId: p.destino,
      }),
    );
    return { esc, p, orden: r.ordenId };
  };
  /** Inserta una conciliación a mano con el rol dueño, copiando lo que dice la orden; `cambios` pisa columnas. */
  const insertar = async (
    d: Awaited<ReturnType<typeof conOrden>>,
    cambios: Readonly<Record<string, unknown>> = {},
  ) => {
    const v: Record<string, unknown> = {
      saldo_teorico: "25",
      respuesta: "NO_SE",
      cantidad_contada: null,
      diferencia: null,
      estado: "PENDIENTE",
      movimiento_id: null,
      ...cambios,
    };
    return dueno.query(
      `insert into conciliacion_de_tanda (empresa_id, orden_id, producto_id, articulo_id, composicion_id, deposito_id, unidad_id, saldo_teorico,
                                          respuesta, cantidad_contada, diferencia, estado, movimiento_id, registrada_por, registrada_en)
       select o.empresa_id, o.id, o.producto_id, o.articulo_id, o.composicion_id, o.deposito_destino_id, 'KILOGRAMO', $2::numeric,
              $3, $4::numeric, $5::numeric, $6, $7::uuid, o.abierta_por, now()
         from orden_de_produccion o where o.id = $1`,
      [
        d.orden,
        v["saldo_teorico"],
        v["respuesta"],
        v["cantidad_contada"],
        v["diferencia"],
        v["estado"],
        v["movimiento_id"],
      ],
    );
  };
  const rechaza = async (trabajo: () => Promise<unknown>, restriccion: string) => {
    await dueno.query("BEGIN");
    try {
      await expect(trabajo()).rejects.toMatchObject({ constraint: restriccion });
    } finally {
      await dueno.query("ROLLBACK");
    }
  };

  it("las restricciones de la tabla dicen lo mismo que el caso de uso", async () => {
    const d = await conOrden();
    await rechaza(
      () => insertar(d, { cantidad_contada: "3" }),
      "conciliacion_de_tanda_coherente_ck",
    ); // «No sé» con cantidad
    await rechaza(() => insertar(d, { diferencia: "0" }), "conciliacion_de_tanda_coherente_ck"); // «No sé» con diferencia 0: la diferencia va VACÍA
    await rechaza(
      () => insertar(d, { estado: "CONCILIADA" }),
      "conciliacion_de_tanda_coherente_ck",
    ); // «No sé» no se concilia
    await rechaza(
      () =>
        insertar(d, {
          respuesta: "CONTADO",
          cantidad_contada: "8",
          diferencia: "16",
          estado: "CONCILIADA",
        }),
      "conciliacion_de_tanda_coherente_ck",
    ); // la diferencia es teórico − contado
    await rechaza(
      () =>
        insertar(d, {
          respuesta: "CONTADO",
          cantidad_contada: "8",
          diferencia: "17",
          estado: "CONCILIADA",
        }),
      "conciliacion_de_tanda_movimiento_ck",
    ); // con diferencia tiene que haber movimiento
    await rechaza(
      () =>
        insertar(d, {
          respuesta: "CONTADO",
          cantidad_contada: "25",
          diferencia: "0",
          estado: "PENDIENTE",
        }),
      "conciliacion_de_tanda_movimiento_ck",
    ); // lo contado igual al teórico queda conciliado
    await rechaza(() => insertar(d, { saldo_teorico: "0" }), "conciliacion_de_tanda_teorico_ck");
    await rechaza(
      () =>
        insertar(d, {
          respuesta: "CONTADO",
          cantidad_contada: "-1",
          diferencia: "26",
          estado: "CONCILIADA",
        }),
      "conciliacion_de_tanda_contada_ck",
    );
    // Lo válido: «No sé»; un excedente sin lote donde entrar (pendiente, sin movimiento); lo contado igual (sin movimiento).
    await dueno.query("BEGIN");
    try {
      await insertar(d);
      await expect(insertar(d)).rejects.toMatchObject({
        constraint: "conciliacion_de_tanda_orden_uk",
      });
    } finally {
      await dueno.query("ROLLBACK");
    }
    await dueno.query("BEGIN");
    try {
      await insertar(d, {
        respuesta: "CONTADO",
        cantidad_contada: "30",
        diferencia: "-5",
        estado: "PENDIENTE",
      });
    } finally {
      await dueno.query("ROLLBACK");
    }
    await dueno.query("BEGIN");
    try {
      await insertar(d, {
        respuesta: "CONTADO",
        cantidad_contada: "25",
        diferencia: "0",
        estado: "CONCILIADA",
      });
    } finally {
      await dueno.query("ROLLBACK");
    }
  });

  it("la fila dice lo mismo que su orden y que el libro: otro depósito, otra unidad o un movimiento ajeno se rechazan", async () => {
    const d = await conOrden();
    const otra = await conOrden();
    await rechaza(
      () =>
        dueno.query(
          `insert into conciliacion_de_tanda (empresa_id, orden_id, producto_id, articulo_id, composicion_id, deposito_id, unidad_id, saldo_teorico,
                                              respuesta, estado, registrada_por, registrada_en)
           select o.empresa_id, o.id, o.producto_id, o.articulo_id, o.composicion_id, o.deposito_id, 'KILOGRAMO', 25, 'NO_SE', 'PENDIENTE', o.abierta_por, now()
             from orden_de_produccion o where o.id = $1`,
          [d.orden],
        ),
      "conciliacion_de_tanda_es_la_de_la_orden",
    ); // el depósito de ORIGEN, no el de destino
    await rechaza(
      () =>
        dueno.query(
          `insert into conciliacion_de_tanda (empresa_id, orden_id, producto_id, articulo_id, composicion_id, deposito_id, unidad_id, saldo_teorico,
                                              respuesta, estado, registrada_por, registrada_en)
           select o.empresa_id, o.id, o.producto_id, o.articulo_id, o.composicion_id, o.deposito_destino_id, 'GRAMO', 25, 'NO_SE', 'PENDIENTE', o.abierta_por, now()
             from orden_de_produccion o where o.id = $1`,
          [d.orden],
        ),
      "conciliacion_de_tanda_es_la_de_la_orden",
    ); // otra unidad que la de stock del artículo
    // Un movimiento que no es el ajuste de esta orden (el consumo de la otra orden).
    const consumo = (
      await dueno.query<{ id: string }>(
        "select id from movimiento_de_stock where origen_id = $1 and clase = 'SALIDA'",
        [otra.orden],
      )
    ).rows[0]?.id;
    await rechaza(
      () =>
        insertar(d, {
          respuesta: "CONTADO",
          cantidad_contada: "8",
          diferencia: "17",
          estado: "CONCILIADA",
          movimiento_id: consumo,
        }),
      "conciliacion_de_tanda_movimiento_es_el_de_la_orden",
    );
  });

  it("la aplicación solo lee e inserta: no cambia ni borra (ni el dueño, que está frenado por el disparador de solo inserción); la RLS está forzada", async () => {
    const privilegios = async (rol: string) =>
      (
        await dueno.query<{ s: boolean; i: boolean; u: boolean; d: boolean; t: boolean }>(
          `select has_table_privilege($1, '${TABLA}', 'SELECT') as s, has_column_privilege($1, '${TABLA}', 'saldo_teorico', 'INSERT') as i,
                  has_any_column_privilege($1, '${TABLA}', 'UPDATE') as u, has_table_privilege($1, '${TABLA}', 'DELETE') as d,
                  has_table_privilege($1, '${TABLA}', 'TRUNCATE') as t`,
          [rol],
        )
      ).rows[0];
    expect(await privilegios("pedernal_app")).toEqual({
      s: true,
      i: true,
      u: false,
      d: false,
      t: false,
    });
    const rls = await dueno.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      "select relrowsecurity, relforcerowsecurity from pg_class where relname = $1",
      [TABLA],
    );
    expect(rls.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    const d = await conOrden();
    await dueno.query("BEGIN");
    try {
      await insertar(d);
      await expect(
        dueno.query(`update ${TABLA} set estado = 'PENDIENTE' where orden_id = $1`, [d.orden]),
      ).rejects.toBeDefined();
    } finally {
      await dueno.query("ROLLBACK");
    }
  });

  it("la reversión FRENA si hay conciliaciones guardadas y no toca nada; sin filas borra la tabla y la función, saca la migración del registro y se puede volver a aplicar", async () => {
    // Con filas cargadas por el caso de uso real: producto con saldo teórico y una respuesta.
    const d = await conOrden();
    valorDe(
      await c.produccion.abrirOrden(d.esc.operador, {
        id: nuevoId(),
        productoId: d.p.masa.producto,
        cantidad: "10",
        unidadId: "KILOGRAMO",
        depositoId: d.p.origen,
        depositoDestinoId: d.p.destino,
        conciliacion: { tipo: "CONTADO", cantidad: "6", unidadId: "KILOGRAMO" },
      }),
    );
    const filas = Number(
      (await dueno.query<{ n: string }>(`select count(*) as n from ${TABLA}`)).rows[0]?.n,
    );
    expect(filas).toBeGreaterThanOrEqual(1);
    await dueno.query("BEGIN");
    try {
      await expect(dueno.query(sql.reversion)).rejects.toThrow(/conciliaciones de tanda guardadas/);
    } finally {
      await dueno.query("ROLLBACK");
    }
    const sigue = await dueno.query<{ n: string }>(`select count(*) as n from ${TABLA}`);
    expect(Number(sigue.rows[0]?.n)).toBe(filas);

    // Sin filas (otra base): la reversión borra y se vuelve a aplicar.
    const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
    const otro = new pg.Client({ connectionString: limpia.base.dueno });
    await otro.connect();
    try {
      await otro.query("BEGIN");
      await otro.query(sql.reversion);
      expect(
        (
          await otro.query<{ t: string | null }>("select to_regclass($1)::text as t", [
            `public.${TABLA}`,
          ])
        ).rows[0]?.t,
      ).toBeNull();
      expect(
        (
          await otro.query<{ f: string | null }>(
            "select to_regprocedure('conciliacion_de_tanda_validar()')::text as f",
          )
        ).rows[0]?.f,
      ).toBeNull();
      expect(
        (await otro.query("select 1 from migracion where nombre = $1", [NOMBRE])).rowCount,
      ).toBe(0);
      // Repetir la reversión no falla ni cambia nada.
      await otro.query(sql.reversion);
      // Y se vuelve a aplicar: la tabla vuelve, con su RLS y sus disparadores.
      await otro.query(sql.migracion);
      expect(
        (
          await otro.query<{ t: string | null }>("select to_regclass($1)::text as t", [
            `public.${TABLA}`,
          ])
        ).rows[0]?.t,
      ).toBe(TABLA);
      const disparadores = await otro.query<{ tgname: string }>(
        "select tgname from pg_trigger where tgrelid = $1::regclass and not tgisinternal order by tgname",
        [TABLA],
      );
      expect(disparadores.rows.map((x) => x.tgname)).toEqual([
        "conciliacion_de_tanda_alta",
        "conciliacion_de_tanda_sin_truncate",
        "conciliacion_de_tanda_solo_insercion",
      ]);
      // Aplicarla dos veces seguidas se frena con un error claro (no pisa una tabla que ya existe).
      await expect(otro.query(sql.migracion)).rejects.toThrow(/la tabla ya existe/);
    } finally {
      await otro.query("ROLLBACK");
      await otro.end();
      await limpia.destruir();
    }
  });
});

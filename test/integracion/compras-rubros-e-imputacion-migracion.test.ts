import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO,
  LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO,
} from "../../src/primitivas/texto/nombre-de-rubro-de-gasto";
import { SELLOS_DE_NIVEL_DEL_COMPROBANTE } from "../../src/modulos/compras/dominio/niveles";
import { claveDeCompra, huellaAlAzar, proveedorDeBase } from "./compras-apoyo";
import { gastoDeBase, rubroDeBase, CUIT_DEL_PROVEEDOR } from "./compras-gastos-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  acepta,
  check,
  clave,
  conAppDe,
  crearMundo,
  denegado,
  intentoDelDueno,
  referencia,
  sinConfirmar,
  type Mundo,
} from "./fiscal-apoyo";
import type { BaseDePruebas } from "./global";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { nombreUnico, numeroUnico } from "./unicos";

/**
 * Migración 0129 (Compras GS-1): rubros de gasto, naturaleza y período del comprobante, rubro del renglón e imputación por sucursal. Se prueba contra una base real: que es ADITIVA (lo ya cargado sigue siendo
 * MERCADERIA, sin período y sin rubro), el sello de nivel GASTO (y que las notas de un gasto lo heredan), la coherencia diferida (un gasto: renglones todos con rubro e imputación; una mercadería: ninguno), la
 * imputación (única por sucursal con «sin sucursal» como una más, suma EXACTA 100,00, solo inserción, solo en la transacción de su comprobante), los rubros (únicos por nombre, inmutables, nunca se borran, un
 * desactivado no entra en un renglón nuevo), el aislamiento entre empresas, los privilegios mínimos del rol de la aplicación y la reversión (frena con datos, repetible, deja las restricciones como antes).
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const REVERSION = () =>
  readFile(
    join(CARPETA_DE_MIGRACIONES, "reversiones", "0129_revertir_rubros_de_gasto_e_imputacion.sql"),
    "utf8",
  );

describe.skipIf(base === null)("0129: rubros de gasto e imputación por sucursal", () => {
  const b = () => base as BaseDePruebas;
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let otra: Mundo;
  let norte: string;
  let proveedor: string;

  beforeAll(async () => {
    aparte = await crearBaseAparte(b());
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    otra = await crearMundo(dueno);
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    proveedor = await proveedorDeBase(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  /** Una mercadería de siempre (sin tocar las columnas nuevas): el código de antes de 0129. */
  const mercaderiaDeSiempre = async (extra = ""): Promise<string> => {
    const id = randomUUID();
    await dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento,
         iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Proveedor Sur', 'CON_COMPROBANTE', $5, $6, $7)${extra}`,
      [id, m.empresa, proveedor, numeroUnico(), claveDeCompra(), huellaAlAzar(), m.persona],
    );
    return id;
  };

  /** Una mercadería de siempre con su renglón sin rubro (la línea solo entra en la transacción de su cabecera). */
  const mercaderiaConRenglon = async (): Promise<string> => {
    await dueno.query("begin");
    try {
      const id = await mercaderiaDeSiempre();
      await dueno.query(
        `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea)
         values ($1, $2, 1, 'Harina', 'kg', 1, 1000, '21', 1000, 210)`,
        [m.empresa, id],
      );
      await dueno.query("commit");
      return id;
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
  };

  it("es aditiva: lo ya cargado queda MERCADERIA, sin período y sin rubro, y el código de antes sigue escribiendo sin tocar nada nuevo", async () => {
    const id = await mercaderiaDeSiempre();
    const fila = (
      await dueno.query<{ naturaleza: string; periodo: string | null; nivel: string }>(
        "select naturaleza, periodo::text, nivel from comprobante_de_proveedor where id = $1",
        [id],
      )
    ).rows[0];
    expect(fila).toEqual({ naturaleza: "MERCADERIA", periodo: null, nivel: "CON_COMPROBANTE" });
    const id2 = await mercaderiaConRenglon();
    const renglon = (
      await dueno.query<{ concepto_id: string | null }>(
        "select concepto_id from linea_de_comprobante where comprobante_id = $1",
        [id2],
      )
    ).rows[0];
    expect(renglon?.concepto_id).toBeNull();
  });

  it("el sello de nivel acepta GASTO (los cuatro de antes siguen); la lista del código es la de la restricción", async () => {
    const { rows } = await dueno.query<{ def: string }>(
      "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'cp_nivel_ck' and conrelid = 'comprobante_de_proveedor'::regclass",
    );
    const valores = [...(rows[0]?.def ?? "").matchAll(/'([A-Z_]+)'::text/g)]
      .map((x) => x[1])
      .sort();
    expect(valores).toEqual([...SELLOS_DE_NIVEL_DEL_COMPROBANTE].sort());
    // Los otros sellos NO cambian: un gasto no tiene recepción, conciliación ni nivel de operación.
    for (const [tabla, nombre] of [
      ["configuracion_de_compras", "configuracion_de_compras_nivel_ck"],
      ["recepcion", "recepcion_nivel_ck"],
      ["conciliacion", "conciliacion_nivel_ck"],
    ] as const) {
      const d = await dueno.query<{ def: string }>(
        "select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1 and conrelid = $2::regclass",
        [nombre, tabla],
      );
      expect(d.rows[0]?.def, nombre).not.toContain("GASTO");
    }
  });

  it("un gasto completo entra (renglón con rubro, imputación al 100 %, período opcional del primer día del mes); el período que no es el primer día se rechaza", async () => {
    const id = await gastoDeBase(dueno, m, proveedor, { periodo: "2026-10-01" });
    const fila = (
      await dueno.query<{ naturaleza: string; nivel: string; periodo: string }>(
        "select naturaleza, nivel, periodo::text from comprobante_de_proveedor where id = $1",
        [id],
      )
    ).rows[0];
    expect(fila).toEqual({ naturaleza: "GASTO", nivel: "GASTO", periodo: "2026-10-01" });
    await expect(gastoDeBase(dueno, m, proveedor, { periodo: "2026-10-15" })).rejects.toMatchObject(
      {
        constraint: "cp_periodo_ck",
      },
    );
  });

  it("la naturaleza y el sello van juntos: GASTO exige sello GASTO; el sello GASTO solo lo lleva un gasto o la nota de una factura de gasto; un gasto es una factura con CUIT", async () => {
    await expect(
      gastoDeBase(dueno, m, proveedor, { nivel: "CON_COMPROBANTE" }),
    ).rejects.toMatchObject({
      constraint: "cp_naturaleza_nivel_ck",
    });
    await expect(
      gastoDeBase(dueno, m, proveedor, { naturaleza: "MERCADERIA", nivel: "GASTO" }),
    ).rejects.toMatchObject({ constraint: "cp_nivel_gasto_ck" });
    await sinConfirmar(dueno, async () => {
      const sinCuit = await intentoDelDueno(
        dueno,
        `insert into comprobante_de_proveedor (empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
           credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, naturaleza, clave_idempotencia, huella, registrado_por)
         values ($1, $2, 'FACTURA', 'FACTURA_A', 1, $3, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Proveedor Sur', 'GASTO', 'GASTO', $4, $5, $6)`,
        [m.empresa, proveedor, numeroUnico(), claveDeCompra(), huellaAlAzar(), m.persona],
      );
      check(sinCuit, "cp_gasto_completo_ck");
      const sinComprobante = await intentoDelDueno(
        dueno,
        `insert into comprobante_de_proveedor (empresa_id, proveedor_id, clase, neto_gravado, no_gravado, exento, iva, tributos_total, credito_fiscal_computable, total_calculado,
           total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, naturaleza, clave_idempotencia, huella, registrado_por)
         values ($1, $2, 'SIN_COMPROBANTE', 100, 0, 0, 0, 0, 0, 100, 100, $6, 'Proveedor Sur', 'GASTO', 'GASTO', $3, $4, $5)`,
        [m.empresa, proveedor, claveDeCompra(), huellaAlAzar(), m.persona, CUIT_DEL_PROVEEDOR],
      );
      check(sinComprobante, "cp_gasto_completo_ck");
    });
  });

  it("la nota de crédito de una factura de gasto hereda el sello GASTO (el código de las notas no cambia) y sigue siendo MERCADERIA de naturaleza", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    const id = randomUUID();
    await dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, comprobante_asociado_id, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado,
         exento, iva, tributos_total, credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'NOTA_DE_CREDITO', $4, 'NOTA_CREDITO_A', 1, $5, '2026-11-11', 100, 0, 0, 21, 0, 21, 121, 121, 'Proveedor Sur', 'GASTO', $6, $7, $8)`,
      [id, m.empresa, proveedor, gasto, numeroUnico(), claveDeCompra(), huellaAlAzar(), m.persona],
    );
    const fila = (
      await dueno.query<{ naturaleza: string; nivel: string }>(
        "select naturaleza, nivel from comprobante_de_proveedor where id = $1",
        [id],
      )
    ).rows[0];
    expect(fila).toEqual({ naturaleza: "MERCADERIA", nivel: "GASTO" });
  });

  it("coherencia diferida: un gasto sin imputación, con un renglón sin rubro o sin renglones no entra; una mercadería con rubro o con imputación tampoco", async () => {
    await expect(gastoDeBase(dueno, m, proveedor, { imputaciones: [] })).rejects.toMatchObject({
      constraint: "cp_gasto_sin_imputacion",
    });
    await expect(gastoDeBase(dueno, m, proveedor, { renglonSinRubro: true })).rejects.toMatchObject(
      {
        constraint: "cp_gasto_renglones_sin_rubro",
      },
    );
    // Una mercadería con rubro Y con imputación: la base rechaza la primera incoherencia que ve (con rubro o con imputación).
    const rechazo = await gastoDeBase(dueno, m, proveedor, { naturaleza: "MERCADERIA" }).then(
      () => null,
      (error: unknown) => (error as { constraint?: string }).constraint ?? null,
    );
    expect(["cp_mercaderia_con_rubro", "cp_mercaderia_con_imputacion"]).toContain(rechazo);
    // Un gasto sin renglones (solo cabecera): el diferido lo rechaza al confirmar.
    await dueno.query("begin");
    const id = randomUUID();
    await dueno.query(
      `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
         credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, naturaleza, clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', 'FACTURA_A', 1, $4, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, $5, 'Proveedor Sur', 'GASTO', 'GASTO', $6, $7, $8)`,
      [
        id,
        m.empresa,
        proveedor,
        numeroUnico(),
        CUIT_DEL_PROVEEDOR,
        claveDeCompra(),
        huellaAlAzar(),
        m.persona,
      ],
    );
    await expect(dueno.query("commit")).rejects.toMatchObject({
      constraint: "cp_gasto_renglones_sin_rubro",
    });
    await dueno.query("rollback").catch(() => undefined);
  });

  it("con rubro, el renglón no lleva producto ni recepción", async () => {
    const rubro = await rubroDeBase(dueno, m);
    const id = await mercaderiaDeSiempre();
    await sinConfirmar(dueno, async () => {
      const r = await intentoDelDueno(
        dueno,
        `insert into linea_de_comprobante (empresa_id, comprobante_id, numero, descripcion, unidad, cantidad_facturada, precio_neto, alicuota, neto_de_linea, iva_de_linea, concepto_id, producto_id)
         values ($1, $2, 9, 'X', 'un', 1, 1, '21', 1, 0, $3, $4)`,
        [m.empresa, id, rubro, randomUUID()],
      );
      expect(r.ok).toBe(false);
    });
  });

  it("imputación: suma EXACTA 100,00; 60 + 40 entra, 60 + 39,99, 60 + 40,01 y una sola fila al 99 no", async () => {
    await gastoDeBase(dueno, m, proveedor, {
      imputaciones: [
        { sucursal: m.sucursal, porcentaje: "60.00" },
        { sucursal: norte, porcentaje: "40.00" },
      ],
    });
    for (const [a, c] of [
      ["60", "39.99"],
      ["60", "40.01"],
      ["99.99", "0.01"],
    ] as const) {
      const r = gastoDeBase(dueno, m, proveedor, {
        imputaciones: [
          { sucursal: m.sucursal, porcentaje: a },
          { sucursal: norte, porcentaje: c },
        ],
      });
      if (a === "99.99") await expect(r).resolves.toBeTruthy();
      else
        await expect(r, `${a}+${c}`).rejects.toMatchObject({
          constraint: "imputacion_de_comprobante_no_suma_cien",
        });
    }
    await expect(
      gastoDeBase(dueno, m, proveedor, {
        imputaciones: [{ sucursal: m.sucursal, porcentaje: "99" }],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_no_suma_cien" });
  });

  it("imputación: «sin sucursal» es una fila más y no se repite; una sucursal tampoco; el porcentaje es de 0,01 a 100,00 con dos decimales; la sucursal es de la misma empresa", async () => {
    await gastoDeBase(dueno, m, proveedor, {
      imputaciones: [
        { sucursal: null, porcentaje: "25" },
        { sucursal: m.sucursal, porcentaje: "75" },
      ],
    });
    await expect(
      gastoDeBase(dueno, m, proveedor, {
        imputaciones: [
          { sucursal: null, porcentaje: "50" },
          { sucursal: null, porcentaje: "50" },
        ],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_sucursal_uk" });
    await expect(
      gastoDeBase(dueno, m, proveedor, {
        imputaciones: [
          { sucursal: norte, porcentaje: "50" },
          { sucursal: norte, porcentaje: "50" },
        ],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_sucursal_uk" });
    await expect(
      gastoDeBase(dueno, m, proveedor, {
        imputaciones: [
          { sucursal: m.sucursal, porcentaje: "0" },
          { sucursal: norte, porcentaje: "100" },
        ],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_porcentaje_ck" });
    await expect(
      gastoDeBase(dueno, m, proveedor, {
        imputaciones: [{ sucursal: otra.sucursal, porcentaje: "100" }],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_sucursal_fkey" });
  });

  it("la imputación es de solo inserción (ni update ni delete ni truncate) y solo entra en la transacción de su comprobante", async () => {
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await sinConfirmar(dueno, async () => {
      for (const texto of [
        "update imputacion_de_comprobante set porcentaje = 50 where comprobante_id = $1",
        "delete from imputacion_de_comprobante where comprobante_id = $1",
      ]) {
        expect((await intentoDelDueno(dueno, texto, [gasto])).ok, texto).toBe(false);
      }
      expect((await intentoDelDueno(dueno, "truncate imputacion_de_comprobante")).ok).toBe(false);
      // Una fila nueva para un comprobante ya confirmado (otra transacción): se rechaza.
      const tardia = await intentoDelDueno(
        dueno,
        "insert into imputacion_de_comprobante (empresa_id, comprobante_id, numero, sucursal_id, porcentaje) values ($1, $2, 2, $3, 10)",
        [m.empresa, gasto, norte],
      );
      expect(tardia.ok).toBe(false);
    });
  });

  it("rubro: único por empresa y clave del nombre (la misma clave en otra empresa es válida); no se borra, no se vacía y lo que lo identifica no cambia; solo se desactiva", async () => {
    const id = await rubroDeBase(dueno, m, "Electricidad");
    await expect(rubroDeBase(dueno, m, "Electricidad")).rejects.toMatchObject({
      constraint: "rubro_de_gasto_nombre_uk",
    });
    await rubroDeBase(dueno, otra, "Electricidad");
    await sinConfirmar(dueno, async () => {
      for (const texto of [
        "update rubro_de_gasto set nombre = 'Otro' where id = $1",
        "update rubro_de_gasto set nombre_clave = 'otro' where id = $1",
        "update rubro_de_gasto set codigo_contable = '5.1' where id = $1",
        "update rubro_de_gasto set empresa_id = '" + otra.empresa + "' where id = $1",
        "delete from rubro_de_gasto where id = $1",
      ]) {
        expect((await intentoDelDueno(dueno, texto, [id])).ok, texto).toBe(false);
      }
      expect((await intentoDelDueno(dueno, "truncate rubro_de_gasto")).ok).toBe(false);
      acepta(
        await intentoDelDueno(dueno, "update rubro_de_gasto set activo = false where id = $1", [
          id,
        ]),
      );
    });
  });

  it("rubro: el nombre y el código siguen la lista de permitidos y los largos de la primitiva; la clave va en minúsculas", async () => {
    expect(LARGO_MAXIMO_DEL_NOMBRE_DE_RUBRO_DE_GASTO).toBe(80);
    expect(LARGO_MAXIMO_DEL_CODIGO_CONTABLE_DE_RUBRO).toBe(40);
    const alta = (nombre: string, clave: string, codigo: string | null) =>
      intentoDelDueno(
        dueno,
        "insert into rubro_de_gasto (empresa_id, nombre, nombre_clave, codigo_contable, creado_por) values ($1, $2, $3, $4, $5)",
        [m.empresa, nombre, clave, codigo, m.persona],
      );
    await sinConfirmar(dueno, async () => {
      acepta(await alta("a".repeat(80), "a".repeat(80), "9".repeat(40)));
      check(await alta("a".repeat(81), "a".repeat(80), null), "rubro_de_gasto_nombre_ck");
      check(await alta("Luz\ngas", "luz gas", null), "rubro_de_gasto_nombre_ck");
      check(await alta("<b>Luz</b>", "<b>luz</b>", null), "rubro_de_gasto_nombre_ck");
      check(await alta("Luz", "Luz", null), "rubro_de_gasto_nombre_clave_ck");
      check(await alta("Luz", "luz", "9".repeat(41)), "rubro_de_gasto_codigo_ck");
      check(await alta("Luz", "luz", "5.1\n01"), "rubro_de_gasto_codigo_ck");
    });
  });

  it("un rubro desactivado no entra en un renglón nuevo; uno de otra empresa tampoco; lo ya cargado no cambia", async () => {
    const inactivo = await rubroDeBase(dueno, m, nombreUnico("Inactivo"), false);
    await expect(gastoDeBase(dueno, m, proveedor, { rubro: inactivo })).rejects.toMatchObject({
      constraint: "linea_de_comprobante_rubro_inactivo",
    });
    const ajeno = await rubroDeBase(dueno, otra);
    await expect(gastoDeBase(dueno, m, proveedor, { rubro: ajeno })).rejects.toMatchObject({
      constraint: "linea_de_comprobante_concepto_fkey",
    });
    // Desactivar un rubro YA usado no toca el renglón ni el gasto.
    const rubro = await rubroDeBase(dueno, m);
    const gasto = await gastoDeBase(dueno, m, proveedor, { rubro });
    await dueno.query("update rubro_de_gasto set activo = false where id = $1", [rubro]);
    const renglon = await dueno.query<{ concepto_id: string }>(
      "select concepto_id from linea_de_comprobante where comprobante_id = $1",
      [gasto],
    );
    expect(renglon.rows[0]?.concepto_id).toBe(rubro);
  });

  it("CONCURRENCIA: desactivar un rubro y usarlo en un renglón a la vez se serializan: nunca queda un renglón con un rubro inactivo", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const rubro = await rubroDeBase(dueno, m);
      const otroCliente = new pg.Client({ connectionString: aparte.base.dueno });
      await otroCliente.connect();
      try {
        const usar = gastoDeBase(otroCliente, m, proveedor, { rubro }).then(
          () => "usado",
          () => "rechazado",
        );
        const apagar = dueno.query("update rubro_de_gasto set activo = false where id = $1", [
          rubro,
        ]);
        const [uso] = await Promise.all([usar, apagar]);
        const usados = await dueno.query<{ n: string }>(
          "select count(*) as n from linea_de_comprobante where concepto_id = $1",
          [rubro],
        );
        // O el renglón entró antes de apagarlo (se ve usado) o se rechazó; nunca entra uno nuevo con el rubro ya inactivo.
        expect(Number(usados.rows[0]?.n)).toBe(uso === "usado" ? 1 : 0);
        const activo = await dueno.query<{ activo: boolean }>(
          "select activo from rubro_de_gasto where id = $1",
          [rubro],
        );
        expect(activo.rows[0]?.activo).toBe(false);
      } finally {
        await otroCliente.end();
      }
    }
  });

  it("el rol de la aplicación: lee solo lo de su empresa; crea un rubro con su propia persona y lo desactiva; NO puede escribir las columnas nuevas ni la imputación, ni cambiar el nombre ni borrar", async () => {
    const propio = await rubroDeBase(dueno, m, nombreUnico("Propio"));
    const ajeno = await rubroDeBase(dueno, otra);
    const gasto = await gastoDeBase(dueno, m, proveedor);
    await conAppDe(aparte.base, m, async (s) => {
      const lista = await s.intentar("select id from rubro_de_gasto");
      expect(lista.ok && lista.rows.map((r) => r["id"])).toContain(propio);
      expect(lista.ok && lista.rows.map((r) => r["id"])).not.toContain(ajeno);
      const imputaciones = await s.intentar("select comprobante_id from imputacion_de_comprobante");
      expect(imputaciones.ok && imputaciones.rows.length).toBeGreaterThan(0);
      expect(imputaciones.ok && imputaciones.rows.map((r) => r["comprobante_id"])).toContain(gasto);
      // Alta de un rubro: con la persona del contexto.
      acepta(
        await s.intentar(
          "insert into rubro_de_gasto (empresa_id, nombre, nombre_clave, creado_por) values ($1, 'Agua', 'agua', $2)",
          [m.empresa, m.persona],
        ),
      );
      // …pero no a nombre de otra persona ni en otra empresa.
      expect(
        (
          await s.intentar(
            "insert into rubro_de_gasto (empresa_id, nombre, nombre_clave, creado_por) values ($1, 'Gas', 'gas', $2)",
            [m.empresa, otra.persona],
          )
        ).ok,
      ).toBe(false);
      expect(
        (
          await s.intentar(
            "insert into rubro_de_gasto (empresa_id, nombre, nombre_clave, creado_por) values ($1, 'Gas', 'gas', $2)",
            [otra.empresa, m.persona],
          )
        ).ok,
      ).toBe(false);
      acepta(await s.intentar("update rubro_de_gasto set activo = false where id = $1", [propio]));
      denegado(await s.intentar("update rubro_de_gasto set nombre = 'X' where id = $1", [propio]));
      denegado(await s.intentar("delete from rubro_de_gasto where id = $1", [propio]));
      // De otra empresa no ve ni cambia nada (RLS): cero filas.
      const ajena = await s.intentar("update rubro_de_gasto set activo = false where id = $1", [
        ajeno,
      ]);
      expect(ajena.ok && ajena.filas).toBe(0);
      // La imputación es de solo inserción (0130 da el INSERT por columna): nadie cambia ni borra una fila, y una fila suelta, fuera de la transacción de su comprobante, no entra (disparador).
      denegado(
        await s.intentar(
          "update imputacion_de_comprobante set porcentaje = 50 where comprobante_id = $1",
          [gasto],
        ),
      );
      denegado(
        await s.intentar("delete from imputacion_de_comprobante where comprobante_id = $1", [
          gasto,
        ]),
      );
      denegado(
        await s.intentar(
          "update linea_de_comprobante set concepto_id = null where comprobante_id = $1",
          [gasto],
        ),
      );
    });
  });

  it("con el permiso de 0130 la aplicación escribe la naturaleza y el período, pero la base sigue rechazando un GASTO incompleto (sin CUIT del proveedor): el permiso no abre la puerta a escribir basura", async () => {
    await conAppDe(aparte.base, m, async (s) => {
      check(
        await s.intentar(
          `insert into comprobante_de_proveedor (empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
             credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_razon_social, nivel, naturaleza, clave_idempotencia, huella, registrado_por)
           values ($1, $2, 'FACTURA', 'FACTURA_A', 1, $3, '2026-11-10', 1000, 0, 0, 210, 0, 210, 1210, 1210, 'Proveedor Sur', 'GASTO', 'GASTO', $4, $5, $6)`,
          [m.empresa, proveedor, numeroUnico(), claveDeCompra(), huellaAlAzar(), m.persona],
        ),
        "cp_gasto_completo_ck",
      );
    });
  });

  it("aislamiento: una imputación o un renglón no apunta a un comprobante, una sucursal ni un rubro de otra empresa (claves foráneas compuestas)", async () => {
    const proveedorAjeno = await proveedorDeBase(dueno, otra);
    await expect(
      gastoDeBase(dueno, otra, proveedorAjeno, {
        imputaciones: [{ sucursal: m.sucursal, porcentaje: "100" }],
      }),
    ).rejects.toMatchObject({ constraint: "imputacion_de_comprobante_sucursal_fkey" });
    const fk = await dueno.query<{ nombre: string; def: string }>(
      `select conname as nombre, pg_get_constraintdef(oid) as def from pg_constraint
        where contype = 'f' and conrelid = any (array['rubro_de_gasto'::regclass, 'imputacion_de_comprobante'::regclass, 'linea_de_comprobante'::regclass])
          and conname in ('linea_de_comprobante_concepto_fkey', 'imputacion_de_comprobante_comprobante_fkey', 'imputacion_de_comprobante_sucursal_fkey')`,
    );
    expect(fk.rows).toHaveLength(3);
    for (const f of fk.rows) expect(f.def, f.nombre).toContain("empresa_id");
    // Las dos tablas nuevas tienen RLS activa y forzada.
    const rls = await dueno.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      "select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('rubro_de_gasto', 'imputacion_de_comprobante')",
    );
    expect(rls.rows).toHaveLength(2);
    expect(rls.rows.every((r) => r.relrowsecurity && r.relforcerowsecurity)).toBe(true);
    void clave;
    void referencia;
  });

  it("la reversión frena si hay rubros, gastos o imputaciones y no cambia nada (ni con confirmación); no cabe aflojarla", async () => {
    const reversion = await REVERSION();
    await sinConfirmar(dueno, async () => {
      const frena = await intentoDelDueno(dueno, reversion);
      expect(frena.ok ? "" : frena.codigo).toBe("55000");
      await dueno.query("set local pedernal.confirmar_reversion = 'SI'");
      const sigue = await intentoDelDueno(dueno, reversion);
      expect(sigue.ok ? "" : sigue.codigo).toBe("55000");
      const columna = await dueno.query(
        "select 1 from information_schema.columns where table_name = 'comprobante_de_proveedor' and column_name = 'naturaleza'",
      );
      expect(columna.rowCount).toBe(1);
    });
  });
});

describe.skipIf(base === null)("0129: reversión sin datos", () => {
  it("deja el esquema como antes (sin columnas ni tablas nuevas, `cp_nivel_ck` con sus cuatro valores), se puede repetir y se puede volver a migrar", async () => {
    const aparte = await crearBaseAparte(base as BaseDePruebas);
    const c = new pg.Client({ connectionString: aparte.base.dueno });
    await c.connect();
    try {
      const reversion = await REVERSION();
      // 0134 (la salida de dinero con rubro) apunta a `rubro_de_gasto`: se revierte antes.
      const posterior = await readFile(
        join(
          CARPETA_DE_MIGRACIONES,
          "reversiones",
          "0134_revertir_salida_de_dinero_con_rubro_y_sucursal.sql",
        ),
        "utf8",
      );
      await c.query("begin");
      try {
        acepta(await intentoDelDueno(c, posterior));
        acepta(await intentoDelDueno(c, reversion));
        acepta(await intentoDelDueno(c, reversion));
        await c.query("commit");
      } catch (error) {
        await c.query("rollback");
        throw error;
      }
      const existe = async (consulta: string) => (await c.query(consulta)).rowCount;
      expect(
        await existe(
          "select 1 from information_schema.tables where table_name in ('rubro_de_gasto', 'imputacion_de_comprobante')",
        ),
      ).toBe(0);
      expect(
        await existe(
          "select 1 from information_schema.columns where (table_name = 'comprobante_de_proveedor' and column_name in ('naturaleza', 'periodo')) or (table_name = 'linea_de_comprobante' and column_name = 'concepto_id')",
        ),
      ).toBe(0);
      const def = (
        await c.query<{ def: string }>(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'cp_nivel_ck' and conrelid = 'comprobante_de_proveedor'::regclass",
        )
      ).rows[0]?.def;
      expect(def).not.toContain("GASTO");
      expect(
        await existe(
          "select 1 from pg_proc where proname in ('compras_gasto_coherente', 'imputacion_de_comprobante_suma_cien', 'rubro_de_gasto_validar', 'linea_de_comprobante_rubro_activo')",
        ),
      ).toBe(0);
      expect(
        await existe(
          "select 1 from migracion where nombre = '0129_rubros_de_gasto_e_imputacion.sql'",
        ),
      ).toBe(0);
    } finally {
      await c.end();
      await aparte.destruir();
    }
  });
});

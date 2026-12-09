import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  HOY,
  HUELLA,
  armarEmpresa,
  cabecera,
  cargarCompleta,
  numeroNuevo,
  type Empresa,
} from "./venta-sin-emision-apoyo";

/**
 * Migración 0158 (CVC-0a; DEC-CVC-030): el tique factura A (81), el tique (83) y la factura T (195) como tipos de comprobante de venta cargado. SQL directo con el rol de la aplicación sobre una base propia: lo
 * que la base admite ahora, lo que sigue rechazando (la clase tiene que concordar con el tipo, un tique no lleva factura asociada, ningún otro tipo entra) y la reversión (frena con filas de los tipos nuevos).
 * Previene: un tipo inventado que se cuela, un tique con una nota o una factura asociada, y una reversión que deje filas que los controles viejos no admiten.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0158_tiques_y_factura_t_de_venta_cargada.sql";
const REVERSION = "reversiones/0158_revertir_tiques_y_factura_t_de_venta_cargada.sql";

describe.skipIf(base === null)("migración 0158: tiques y factura T (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let e: Empresa;
  const b = () => propia.base;
  const archivo = (nombre: string) => readFile(join(CARPETA_DE_MIGRACIONES, nombre), "utf8");

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    e = await armarEmpresa(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const cargar = (clase: string, tipo: string, extra: Record<string, unknown> = {}) =>
    conAppDe(b(), m, async (s) => {
      const id = await cargarCompleta(s, e, { clase, tipo, ...extra });
      acepta(await s.confirmar());
      return id;
    });
  const rechaza = (
    restriccion: string,
    clase: string,
    tipo: string,
    extra: Record<string, unknown> = {},
  ) =>
    conAppDe(b(), m, async (s) => {
      const r = await cabecera(s, e, { clase, tipo, ...extra });
      expect(check(r, restriccion)).toBeUndefined();
    });

  it("admite el tique factura A, el tique y la factura T; los dos primeros con la clase TIQUE y la T con la clase FACTURA", async () => {
    await cargar("TIQUE", "TIQUE_FACTURA_A");
    await cargar("TIQUE", "TIQUE");
    await cargar("FACTURA", "FACTURA_T");
    const { rows } = await dueno.query<{ tipo: string; clase: string }>(
      "select tipo, clase from comprobante_de_venta_cargado where tipo in ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T') order by tipo",
    );
    expect(rows).toEqual([
      { tipo: "FACTURA_T", clase: "FACTURA" },
      { tipo: "TIQUE", clase: "TIQUE" },
      { tipo: "TIQUE_FACTURA_A", clase: "TIQUE" },
    ]);
  });

  it("la clase tiene que concordar con el tipo y ningún otro tipo entra", async () => {
    await rechaza("cvc_c_clase_tipo_ck", "TIQUE", "FACTURA_A");
    await rechaza("cvc_c_clase_tipo_ck", "FACTURA", "TIQUE");
    await rechaza("cvc_c_clase_tipo_ck", "FACTURA", "TIQUE_FACTURA_A");
    await rechaza("cvc_c_clase_tipo_ck", "TIQUE", "FACTURA_T");
    await rechaza("cvc_c_clase_tipo_ck", "NOTA_DE_CREDITO", "TIQUE");
    await rechaza("cvc_c_tipo_ck", "FACTURA", "FACTURA_X");
    await rechaza("cvc_c_tipo_ck", "NOTA_DE_DEBITO", "NOTA_DEBITO_T");
    await rechaza("cvc_c_clase_ck", "NOTA_DE_CREDITO_T", "NOTA_CREDITO_A");
  });

  it("un tique no lleva factura asociada (como una factura): lo rechaza la base aunque no haya disparadores; una nota sigue necesitándola", async () => {
    const factura = await cargar("FACTURA", "FACTURA_A");
    // Con la aplicación, el disparador de la nota se anticipa al control: de todas formas no entra.
    for (const [clase, tipo] of [
      ["TIQUE", "TIQUE"],
      ["FACTURA", "FACTURA_T"],
    ] as const) {
      await conAppDe(b(), m, async (s) => {
        expect((await cabecera(s, e, { clase, tipo, asociada: factura })).ok).toBe(false);
      });
    }
    await rechaza("cvc_c_nota_ck", "NOTA_DE_CREDITO", "NOTA_CREDITO_A");
    // El control mismo, sin los disparadores de la tabla (el dueño de la base): un tique con factura asociada no cumple `cvc_c_factura_sin_asociada_ck`.
    await dueno.query("alter table comprobante_de_venta_cargado disable trigger user");
    try {
      await expect(
        dueno.query(
          `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, fecha_negocio, factura_asociada_id,
              neto_gravado, no_gravado, exento, iva, total, medio_de_pago_id, estado, origen, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, 'TIQUE', 'TIQUE', $4, $5, $5, $6, 1000, 0, 0, 210, 1210, $7, 'REGISTRADO', 'MANUAL', $8, $9, $10)`,
          [
            m.empresa,
            e.punto,
            e.sucursal,
            numeroNuevo(),
            HOY,
            factura,
            e.medio,
            claveNueva(),
            HUELLA,
            m.persona,
          ],
        ),
      ).rejects.toMatchObject({ constraint: "cvc_c_factura_sin_asociada_ck" });
    } finally {
      await dueno.query("alter table comprobante_de_venta_cargado enable trigger user");
    }
  });

  it("el número inicial por punto admite los tres tipos nuevos y rechaza cualquier otro", async () => {
    for (const tipo of ["TIQUE_FACTURA_A", "TIQUE", "FACTURA_T"]) {
      await conAppDe(b(), m, async (s) => {
        acepta(
          await s.intentar(
            "insert into numero_inicial_de_punto_externo (empresa_id, punto_id, tipo, numero) values ($1, $2, $3, 5)",
            [m.empresa, e.punto, tipo],
          ),
        );
        acepta(await s.confirmar());
      });
    }
    await conAppDe(b(), m, async (s) => {
      expect(
        check(
          await s.intentar(
            "insert into numero_inicial_de_punto_externo (empresa_id, punto_id, tipo, numero) values ($1, $2, 'FACTURA_X', 5)",
            [m.empresa, e.punto],
          ),
          "nipe_tipo_ck",
        ),
      ).toBeUndefined();
    });
  });

  it("no se aplica dos veces", async () => {
    await expect(dueno.query(await archivo(MIGRACION))).rejects.toThrow(/no se repite/);
  });

  it("la reversión frena con filas de los tipos nuevos; sin ellas restituye los controles de 0154 y se puede repetir; volver a aplicar los vuelve a admitir", async () => {
    const reversion = await archivo(REVERSION);
    await expect(dueno.query(reversion)).rejects.toThrow(/no se revierte/);
    // Sin borrado en la aplicación: para esta prueba el dueño de la base vacía lo que depende de los tipos nuevos, sin disparadores.
    const tablas = [
      "comprobante_de_venta_cargado",
      "linea_de_venta_cargada",
      "importe_por_alicuota_de_venta_cargada",
      "numero_inicial_de_punto_externo",
    ];
    for (const t of tablas) await dueno.query(`alter table ${t} disable trigger user`);
    try {
      await dueno.query(
        `delete from linea_de_venta_cargada where comprobante_id in (select id from comprobante_de_venta_cargado where tipo in ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T'))`,
      );
      await dueno.query(
        `delete from importe_por_alicuota_de_venta_cargada where comprobante_id in (select id from comprobante_de_venta_cargado where tipo in ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T'))`,
      );
      await dueno.query(
        "delete from comprobante_de_venta_cargado where tipo in ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T')",
      );
      await dueno.query(
        "delete from numero_inicial_de_punto_externo where tipo in ('TIQUE_FACTURA_A', 'TIQUE', 'FACTURA_T')",
      );
    } finally {
      for (const t of tablas) await dueno.query(`alter table ${t} enable trigger user`);
    }
    await dueno.query(reversion);
    await dueno.query(reversion); // repetirla no cambia nada
    await conAppDe(b(), m, async (s) => {
      expect(
        check(await cabecera(s, e, { clase: "TIQUE", tipo: "TIQUE" }), "cvc_c_clase_ck"),
      ).toBeUndefined();
    });
    // Los controles de 0154 siguen admitiendo lo de siempre.
    await cargar("FACTURA", "FACTURA_B");
    await dueno.query(await archivo(MIGRACION));
    await cargar("TIQUE", "TIQUE");
  });
});

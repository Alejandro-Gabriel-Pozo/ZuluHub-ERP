import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, clave, conAppDe, crearMundo, referencia, type Mundo } from "./fiscal-apoyo";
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
 * Migración 0166 (CVC-7b; DEC-CVC-024, 025 y 032): lo que necesita el importador de ARCA. SQL directo con el rol de la aplicación sobre una base aparte: las columnas nuevas (solo de lo importado), el desglose y la nota de crédito relajados
 * SOLO para ARCA, el lote con su clave primaria como idempotencia, el aislamiento y la reversión (frena con datos importados o lotes; sin ellos restituye 0156 y 0154 y se puede repetir).
 * Previene: una columna de ARCA en un comprobante manual, un cierre inexacto en lo manual, una nota de crédito sin factura fuera del importador, un lote confirmado dos veces y una reversión que deje filas que los controles viejos no admiten.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0166_importacion_de_comprobantes_de_arca.sql";
const REVERSION = "reversiones/0166_revertir_importacion_de_comprobantes_de_arca.sql";

describe.skipIf(base === null)("migración 0166: importación de ARCA (SQL directo)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let e: Empresa;
  let importacion: string;
  const b = () => propia.base;
  const archivo = (nombre: string) => readFile(join(CARPETA_DE_MIGRACIONES, nombre), "utf8");

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundo(dueno);
    e = await armarEmpresa(dueno, m);
    importacion = await conAppDe(b(), m, async (s) => {
      const id = randomUUID();
      acepta(
        await s.intentar(
          `insert into importacion_de_comprobantes (id, empresa_id, sha256, cantidad_nuevas, cantidad_ya_cargadas, cantidad_con_problemas, subida_por)
           values ($1, $2, $3, 0, 0, 0, $4)`,
          [id, m.empresa, HUELLA, m.persona],
        ),
      );
      acepta(await s.confirmar());
      return id;
    });
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  let fila = 1;
  type Extras = Partial<{
    clase: string;
    tipo: string;
    estado: string;
    neto: string | null;
    noGravado: string | null;
    exento: string | null;
    iva: string | null;
    total: string;
    asociada: string | null;
    origen: string;
    otros: string | null;
    ivaCalculado: string | null;
    reintegro: string | null;
    difCierre: string | null;
    difIva: string | null;
    marca: boolean;
    tipoDocumento: number | null;
    documento: string | null;
  }>;
  /** Un comprobante de ARCA (pendiente por defecto) con las columnas nuevas; `origen: "MANUAL"` para probar que lo manual no las lleva. */
  const insertar = (x: Extras = {}) =>
    conAppDe(b(), m, async (s) => {
      const origen = x.origen ?? "ARCA";
      const r = await s.intentar(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, factura_asociada_id,
            neto_gravado, no_gravado, exento, iva, total, estado, origen, importacion_id, fila_de_importacion, clave_idempotencia, huella, registrado_por,
            otros_tributos, iva_calculado, reintegro, diferencia_de_cierre, diferencia_de_iva, diferencia_con_arca, receptor_tipo_documento, receptor_documento)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28) returning id`,
        [
          m.empresa,
          e.punto,
          e.sucursal,
          x.clase ?? "FACTURA",
          x.tipo ?? "FACTURA_B",
          numeroNuevo(),
          HOY,
          x.asociada ?? null,
          x.neto === undefined ? "1000.00" : x.neto,
          x.noGravado === undefined ? "0.00" : x.noGravado,
          x.exento === undefined ? "0.00" : x.exento,
          x.iva === undefined ? "210.00" : x.iva,
          x.total ?? "1210.10",
          x.estado ?? "PENDIENTE_DE_COMPLETAR",
          origen,
          origen === "ARCA" ? importacion : null,
          origen === "ARCA" ? fila++ : null,
          claveNueva(),
          HUELLA,
          m.persona,
          x.otros ?? null,
          x.ivaCalculado ?? null,
          x.reintegro ?? null,
          x.difCierre ?? null,
          x.difIva ?? null,
          x.marca ?? false,
          x.tipoDocumento ?? null,
          x.documento ?? null,
        ],
      );
      if (r.ok) acepta(await s.confirmar());
      return r;
    });
  const entra = async (x: Extras) => expect((await insertar(x)).ok).toBe(true);
  const rechaza = async (restriccion: string, x: Extras) =>
    expect(check(await insertar(x), restriccion)).toBeUndefined();

  it("lo cargado a mano sigue entrando igual y sus columnas nuevas quedan nulas o en false", async () => {
    const id = await conAppDe(b(), m, async (s) => {
      const id = await cargarCompleta(s, e, {});
      acepta(await s.confirmar());
      return id;
    });
    const { rows } = await dueno.query(
      `select otros_tributos, iva_calculado, diferencia_de_cierre, diferencia_de_iva, diferencia_con_arca, reintegro, receptor_tipo_documento
         from comprobante_de_venta_cargado where id = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        otros_tributos: null,
        iva_calculado: null,
        diferencia_de_cierre: null,
        diferencia_de_iva: null,
        diferencia_con_arca: false,
        reintegro: null,
        receptor_tipo_documento: null,
      },
    ]);
  });

  it("un comprobante cargado a mano NO lleva ninguna columna de ARCA", async () => {
    await rechaza("cvc_c_importado_ck", {
      origen: "MANUAL",
      estado: "REGISTRADO",
      total: "1210.00",
      ivaCalculado: "210.00",
    });
    await rechaza("cvc_c_importado_ck", {
      origen: "MANUAL",
      estado: "REGISTRADO",
      total: "1210.00",
      marca: true,
    });
    await rechaza("cvc_c_importado_ck", {
      origen: "MANUAL",
      estado: "REGISTRADO",
      total: "1210.00",
      otros: "1.00",
    });
  });

  it("el desglose de ARCA no exige la suma exacta (0,10 de diferencia entra); el de lo manual sigue exacto y un pendiente manual no lleva desglose", async () => {
    await entra({ total: "1210.10", otros: "0.00", ivaCalculado: "210.00", marca: false });
    await entra({ total: "1215.00", marca: true }); // la alarma la decide la aplicación; la base no repite el 0,10
    await rechaza("cvc_c_desglose_ck", {
      origen: "MANUAL",
      estado: "REGISTRADO",
      total: "1210.10",
    });
    await rechaza("cvc_c_desglose_ck", {
      origen: "MANUAL",
      estado: "PENDIENTE_DE_COMPLETAR",
      total: "1210.00",
    });
  });

  it("el desglose de ARCA tiene los cuatro importes o ninguno (un tique entra solo con el total)", async () => {
    await entra({
      clase: "TIQUE",
      tipo: "TIQUE",
      neto: null,
      noGravado: null,
      exento: null,
      iva: null,
      total: "800.00",
    });
    await rechaza("cvc_c_desglose_ck", { neto: "1000.00", noGravado: null, total: "1210.00" });
    await rechaza("cvc_c_desglose_ck", { neto: null, iva: "210.00", total: "1210.00" });
  });

  it("una nota de crédito de ARCA entra sin factura mientras está pendiente o anulada; completada o manual necesita su factura", async () => {
    await entra({ clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_B", total: "1210.00" });
    await rechaza("cvc_c_nota_ck", {
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_B",
      estado: "REGISTRADO",
      total: "1210.00",
      neto: "1000.00",
    });
    await rechaza("cvc_c_nota_ck", {
      origen: "MANUAL",
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_B",
      estado: "REGISTRADO",
      total: "1210.00",
    });
  });

  it("el reintegro es solo de la factura T y positivo", async () => {
    await entra({
      clase: "FACTURA",
      tipo: "FACTURA_T",
      total: "628099.17",
      neto: "628099.19",
      iva: "131900.83",
      reintegro: "131900.85",
      difCierre: "0.00",
    });
    await rechaza("cvc_c_reintegro_forma_ck", { tipo: "FACTURA_B", reintegro: "5.00" });
    await rechaza("cvc_c_reintegro_ck", { tipo: "FACTURA_T", reintegro: "0.00" });
  });

  it("las diferencias con signo son exactamente lo que dicen las columnas de la misma fila (una que no cierra se rechaza)", async () => {
    // Por defecto: neto 1000,00 + IVA 210,00 contra un total de 1210,10 → el cierre da -0,10.
    await entra({ difCierre: "-0.10" });
    await rechaza("cvc_c_dif_cierre_forma_ck", { difCierre: "0.00" });
    await rechaza("cvc_c_dif_cierre_forma_ck", { difCierre: "0.10" });
    // Otros tributos suman a las partes; el reintegro resta.
    await entra({ otros: "5.00", difCierre: "4.90" });
    await entra({
      tipo: "FACTURA_T",
      total: "1100.00",
      reintegro: "110.00",
      neto: "1000.00",
      iva: "210.00",
      difCierre: "0.00",
    });
    await rechaza("cvc_c_dif_cierre_forma_ck", {
      tipo: "FACTURA_T",
      total: "1100.00",
      reintegro: "110.00",
      neto: "1000.00",
      iva: "210.00",
      difCierre: "110.00",
    });
    // El IVA de ARCA contra el calculado por el sistema.
    await entra({ ivaCalculado: "210.05", difIva: "-0.05" });
    await rechaza("cvc_c_dif_iva_forma_ck", { ivaCalculado: "210.05", difIva: "0.05" });
    await rechaza("cvc_c_dif_iva_forma_ck", { ivaCalculado: null, difIva: "0.00" });
    // Con una parte del desglose nula el desglose ya se rechaza (los cuatro o ninguno) y la diferencia no pasa «por NULL».
    await rechaza("cvc_c_desglose_ck", { iva: null, difCierre: "0.00" });
    await rechaza("cvc_c_desglose_ck", { exento: null, difCierre: "-0.10" });
    await rechaza("cvc_c_dif_cierre_forma_ck", {
      neto: null,
      noGravado: null,
      exento: null,
      iva: null,
      difCierre: "5.00",
    });
    // Un tique que entra solo con el total no tiene qué diferir.
    const tique = {
      clase: "TIQUE",
      tipo: "TIQUE",
      neto: null,
      noGravado: null,
      exento: null,
      iva: null,
    };
    await entra({ ...tique, difCierre: "0.00", difIva: "0.00" });
    await rechaza("cvc_c_dif_cierre_forma_ck", { ...tique, difCierre: "1.00" });
    await rechaza("cvc_c_dif_iva_forma_ck", { ...tique, difIva: "0.01" });
  });

  it("el tipo de documento es uno de la tabla de ARCA y necesita un documento", async () => {
    await entra({ tipoDocumento: 96, documento: "30111222" });
    await entra({ tipoDocumento: 80, documento: "20123456786" });
    await rechaza("cvc_c_tipo_documento_ck", { tipoDocumento: 95, documento: "30111222" });
    await rechaza("cvc_c_tipo_documento_forma_ck", { tipoDocumento: 96, documento: null });
  });

  it("los importes por alícuota admiten el IVA calculado", async () => {
    const id = await conAppDe(b(), m, async (s) => {
      const r = await s.intentar(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, total,
            estado, origen, importacion_id, fila_de_importacion, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_B', $4, $5, 1000, 0, 0, 210, 1210, 'PENDIENTE_DE_COMPLETAR', 'ARCA', $6, $7, $8, $9, $10) returning id`,
        [
          m.empresa,
          e.punto,
          e.sucursal,
          numeroNuevo(),
          HOY,
          importacion,
          fila++,
          claveNueva(),
          HUELLA,
          m.persona,
        ],
      );
      acepta(r);
      const cid = r.ok ? (r.rows[0] as { id: string }).id : "";
      acepta(
        await s.intentar(
          "insert into importe_por_alicuota_de_venta_cargada (empresa_id, comprobante_id, alicuota, neto, iva, iva_calculado) values ($1, $2, '21', 1000, 210, 210)",
          [m.empresa, cid],
        ),
      );
      acepta(await s.confirmar());
      return cid;
    });
    const { rows } = await dueno.query(
      "select iva_calculado from importe_por_alicuota_de_venta_cargada where comprobante_id = $1",
      [id],
    );
    expect(rows).toEqual([{ iva_calculado: "210.00" }]);
  });

  describe("el lote de importación", () => {
    const lote = (punto: string, sucursal: string, persona = m.persona) =>
      conAppDe(b(), m, async (s) => {
        const r = await s.intentar(
          `insert into lote_de_importacion (empresa_id, importacion_id, punto_de_venta_externo_id, sucursal_id, cantidad_nuevas, cantidad_ya_cargadas, confirmado_por)
           values ($1, $2, $3, $4, 5, 2, $5)`,
          [m.empresa, importacion, punto, sucursal, persona],
        );
        if (r.ok) acepta(await s.confirmar());
        return r;
      });

    it("confirmar el mismo lote dos veces deja UNO solo (la clave primaria es la idempotencia) y la repetición lo dice", async () => {
      expect((await lote(e.punto, e.sucursal)).ok).toBe(true);
      expect(clave(await lote(e.punto, e.sucursal), "lote_de_importacion_pkey")).toBeUndefined();
      const { rows } = await dueno.query("select count(*)::int as n from lote_de_importacion");
      expect(rows).toEqual([{ n: 1 }]);
    });

    it("el punto tiene que ser de la sucursal que se dice, y el lote lo firma quien lo confirma", async () => {
      expect(
        referencia(await lote(e.puntoDeOtraSucursal, e.sucursal), "ldi_punto_fkey"),
      ).toBeUndefined();
      expect((await lote(e.puntoDeOtraSucursal, e.otraSucursal, randomUUID())).ok).toBe(false);
    });

    it("un lote no se cambia ni se borra", async () => {
      await expect(
        dueno.query("update lote_de_importacion set cantidad_nuevas = 99"),
      ).rejects.toThrow();
      await expect(dueno.query("delete from lote_de_importacion")).rejects.toThrow();
    });
  });

  it("no se aplica dos veces", async () => {
    await expect(dueno.query(await archivo(MIGRACION))).rejects.toThrow(/nace en 0166/);
  });

  it("la reversión frena con lotes o con datos de ARCA; sin ellos restituye 0156 y 0154 y se puede repetir; volver a aplicar lo deja como estaba", async () => {
    const reversion = await archivo(REVERSION);
    await expect(dueno.query(reversion)).rejects.toThrow(/no se revierte/);
    const tablas = [
      "lote_de_importacion",
      "comprobante_de_venta_cargado",
      "linea_de_venta_cargada",
      "importe_por_alicuota_de_venta_cargada",
    ];
    for (const t of tablas) await dueno.query(`alter table ${t} disable trigger user`);
    try {
      await dueno.query("delete from lote_de_importacion");
      await dueno.query(
        "delete from importe_por_alicuota_de_venta_cargada where comprobante_id in (select id from comprobante_de_venta_cargado where origen = 'ARCA')",
      );
      await dueno.query("delete from comprobante_de_venta_cargado where origen = 'ARCA'");
    } finally {
      for (const t of tablas) await dueno.query(`alter table ${t} enable trigger user`);
    }
    await dueno.query(reversion);
    await dueno.query(reversion); // repetirla no cambia nada
    const { rows } = await dueno.query(
      "select count(*)::int as n from information_schema.columns where table_name = 'comprobante_de_venta_cargado' and column_name in ('iva_calculado', 'reintegro', 'otros_tributos')",
    );
    expect(rows).toEqual([{ n: 0 }]);
    // Con los controles viejos, lo de ARCA con desglose que no suma ya no entra... y lo manual sigue entrando.
    await conAppDe(b(), m, async (s) => {
      expect(
        check(
          await cabecera(s, e, { origen: "MANUAL", estado: "REGISTRADO", total: "1210.10" }),
          "cvc_c_desglose_ck",
        ),
      ).toBeUndefined();
    });
    await conAppDe(b(), m, async (s) => {
      await cargarCompleta(s, e, {});
      acepta(await s.confirmar());
    });
    await dueno.query(await archivo(MIGRACION));
    await entra({ total: "1210.10" });
  });
});

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveNueva } from "./caja-apoyo";
import { crearBaseAparte } from "./entorno";
import { acepta, check, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import {
  HUELLA,
  HOY,
  armarEmpresa,
  numeroNuevo,
  pendienteDelDueno,
  type Empresa,
} from "./venta-sin-emision-apoyo";

/**
 * Migración 0156 (CVC-2c): anular un comprobante PENDIENTE_DE_COMPLETAR. SQL directo con el rol de la aplicación sobre una base propia.
 * Previene: un pendiente equivocado que no se puede anular nunca (la 0154 lo rechazaba con cvc_c_desglose_ck), un pendiente con el desglose a medias, y una reversión que borre o invente datos de un pendiente anulado.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const MIGRACION = "0156_anulacion_de_pendiente_de_venta_cargada.sql";
const REVERSION = "reversiones/0156_revertir_anulacion_de_pendiente_de_venta_cargada.sql";

describe.skipIf(base === null)("migración 0156: anular un pendiente de venta cargada", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let m: Mundo;
  let e: Empresa;
  const b = () => propia.base;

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

  /** Anula con el rol de la aplicación y, si la base lo acepta, confirma (si no, la transacción se deshace al cerrar). */
  const anularConLaApp = (id: string) =>
    conAppDe(b(), m, async (s) => {
      const r = await s.intentar(
        `update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = $2, anulado_en = now(), motivo_de_anulacion = 'No es nuestro' where id = $1`,
        [id, m.persona],
      );
      if (r.ok) await s.confirmar();
      return r;
    });
  const fila = async (id: string) =>
    (
      await dueno.query<{
        estado: string;
        neto_gravado: string | null;
        iva: string | null;
        total: string;
        anulado_por: string | null;
        anulado_en: Date | null;
        motivo_de_anulacion: string | null;
      }>(
        "select estado, neto_gravado, iva, total, anulado_por, anulado_en, motivo_de_anulacion from comprobante_de_venta_cargado where id = $1",
        [id],
      )
    ).rows[0];

  it("anular un pendiente funciona: queda ANULADO con quién, cuándo y motivo, conserva el total y el desglose sigue vacío", async () => {
    const id = await pendienteDelDueno(dueno, e);
    acepta(await anularConLaApp(id));
    const f = await fila(id);
    expect(f).toMatchObject({
      estado: "ANULADO",
      neto_gravado: null,
      iva: null,
      total: "1210.00",
      anulado_por: m.persona,
      motivo_de_anulacion: "No es nuestro",
    });
    expect(f?.anulado_en).not.toBeNull();
  });

  it("anular dos veces no cambia nada: un anulado no se reescribe", async () => {
    const id = await pendienteDelDueno(dueno, e);
    acepta(await anularConLaApp(id));
    const segunda = await anularConLaApp(id);
    expect(check(segunda, "comprobante_de_venta_cargado_anulado_inmutable")).toBeUndefined();
    expect((await fila(id))?.motivo_de_anulacion).toBe("No es nuestro");
  });

  it("la restricción nueva sigue rechazando un pendiente con el desglose a medias, y un registrado sin desglose", async () => {
    const insertar = (estado: string, neto: string | null, medio: string | null, aCuenta = false) =>
      dueno.query(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado, neto_gravado,
            medio_de_pago_id, a_cuenta, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1210.00, $6, $7, $8, $9, $10, $11, $12)`,
        [
          e.m.empresa,
          e.punto,
          e.sucursal,
          numeroNuevo(),
          HOY,
          estado,
          neto,
          medio,
          aCuenta,
          claveNueva(),
          HUELLA,
          e.m.persona,
        ],
      );
    await expect(insertar("PENDIENTE_DE_COMPLETAR", "1000.00", null)).rejects.toMatchObject({
      constraint: "cvc_c_desglose_ck",
    });
    await expect(insertar("REGISTRADO", null, e.medio)).rejects.toMatchObject({
      constraint: "cvc_c_desglose_ck",
    });
  });

  it("la restricción nueva rechaza un PENDIENTE con el desglose completo y cuadrado (un pendiente ya completo es incoherente)", async () => {
    await expect(
      dueno.query(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado, neto_gravado,
            no_gravado, exento, iva, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, $5, 1210.00, 'PENDIENTE_DE_COMPLETAR', 1000, 0, 0, 210, $6, $7, $8)`,
        [e.m.empresa, e.punto, e.sucursal, numeroNuevo(), HOY, claveNueva(), HUELLA, e.m.persona],
      ),
    ).rejects.toMatchObject({ constraint: "cvc_c_desglose_ck" });
  });

  it("la reversión frena si hay un anulado sin desglose; sin él restituye la restricción anterior (anular un pendiente vuelve a fallar) y se puede repetir; reaplicar la migración la relaja", async () => {
    const reversion = await readFile(join(CARPETA_DE_MIGRACIONES, REVERSION), "utf8");
    const migracion = await readFile(join(CARPETA_DE_MIGRACIONES, MIGRACION), "utf8");
    // Hay un pendiente anulado de la prueba anterior: la reversión no lo borra ni lo inventa.
    await expect(dueno.query(reversion)).rejects.toThrow(/anulados sin desglose/);
    // El dueño de la base lo deja fuera de la prueba: ningún anulado sin desglose.
    await dueno.query("alter table comprobante_de_venta_cargado disable trigger user");
    await dueno.query(
      "update comprobante_de_venta_cargado set estado = 'REGISTRADO', neto_gravado = 1000, no_gravado = 0, exento = 0, iva = 210, a_cuenta = true, anulado_por = null, anulado_en = null, motivo_de_anulacion = null where estado = 'ANULADO' and neto_gravado is null",
    );
    await dueno.query("alter table comprobante_de_venta_cargado enable trigger user");
    await dueno.query(reversion);
    await dueno.query(reversion);
    const id = await pendienteDelDueno(dueno, e);
    // Con la restricción restituida tal como la dejó 0154: un pendiente no se puede anular y el tramo «completo» no mira el estado.
    const sinMigracion = await anularConLaApp(id);
    expect(check(sinMigracion, "cvc_c_desglose_ck")).toBeUndefined();
    expect(
      (await dueno.query("select 1 from migracion where nombre = $1", [MIGRACION])).rowCount,
    ).toBe(0);
    await dueno.query(migracion);
    acepta(await anularConLaApp(id));
    expect((await fila(id))?.estado).toBe("ANULADO");
  });
});

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "./clientes-apoyo";
import { claveDeCompra, huellaAlAzar } from "./compras-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * El conteo de «Otro tributo» del Libro IVA Compras contra la base real (DEC-COM-233): 0, 1 y varios, los anulados fuera (con la anulación dentro o fuera del rango), otro período fuera y nada de otra empresa. Los
 * comprobantes entran por SQL del dueño: lo «sin clasificar» ya no se puede cargar por la aplicación.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: Libro IVA, lo que quedó en «Otro tributo»", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const armar = async () => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    return { e, proveedor };
  };
  type M = Awaited<ReturnType<typeof armar>>;

  /** Una factura C (sin IVA) de 1000 con un tributo de 10. */
  const cargar = async (
    m: M,
    tipo: "OTRO_TRIBUTO" | "PERCEPCION_SIN_CLASIFICAR" | "PERCEPCION_IVA",
    fecha = "2026-10-10",
  ): Promise<string> => {
    const id = randomUUID();
    await c.dueno.query("begin");
    try {
      await c.dueno.query(
        `insert into comprobante_de_proveedor (id, empresa_id, proveedor_id, clase, tipo, punto_de_venta, numero, fecha_del_comprobante, neto_gravado, no_gravado, exento, iva, tributos_total,
           credito_fiscal_computable, total_calculado, total_segun_factura, proveedor_cuit, proveedor_razon_social, nivel, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_C', 4, $4, $5, 1000, 0, 0, 0, 10, 0, 1010, 1010, $6, 'Proveedor Sur', 'CON_COMPROBANTE', $7, $8, $9)`,
        [
          id,
          m.e.empresa,
          m.proveedor,
          numeroUnico(),
          fecha,
          cuitUnico(),
          claveDeCompra(),
          huellaAlAzar(),
          m.e.personaDelGerente,
        ],
      );
      await c.dueno.query(
        "insert into tributo_de_comprobante (empresa_id, comprobante_id, numero, tipo, descripcion, importe) values ($1, $2, 1, $3, $4, 10)",
        [m.e.empresa, id, tipo, tipo === "OTRO_TRIBUTO" ? "Tasa municipal" : null],
      );
      await c.dueno.query("commit");
    } catch (error) {
      await c.dueno.query("rollback");
      throw error;
    }
    return id;
  };
  const anular = (m: M, id: string, en: string) =>
    c.dueno.query(
      `update comprobante_de_proveedor set estado = 'ANULADO', anulado_por = $1, anulado_en = $2::timestamptz, motivo_de_anulacion = 'Error de carga' where id = $3 and empresa_id = $4`,
      [m.e.personaDelGerente, en, id, m.e.empresa],
    );
  const cuantos = async (m: M, desde = "2026-10-01", hasta = "2026-10-31") =>
    valorDe(await c.consultas.libroIvaCompras(m.e.gerente, { desde, hasta })).importesEnOtroTributo;

  it("0, 1 y varios; anulados dentro y fuera del rango no cuentan; ni otro mes ni otra empresa", async () => {
    const m = await armar();
    const otra = await armar();
    await cargar(m, "PERCEPCION_IVA");
    expect(await cuantos(m)).toBe(0);
    await cargar(m, "OTRO_TRIBUTO");
    expect(await cuantos(m)).toBe(1);
    await cargar(m, "PERCEPCION_SIN_CLASIFICAR");
    await cargar(m, "OTRO_TRIBUTO", "2026-09-10");
    await cargar(otra, "OTRO_TRIBUTO");
    expect(await cuantos(m)).toBe(2);
    const dentro = await cargar(m, "OTRO_TRIBUTO");
    const fuera = await cargar(m, "OTRO_TRIBUTO");
    expect(await cuantos(m)).toBe(4);
    await anular(m, dentro, "2026-10-20T15:00:00Z");
    await anular(m, fuera, "2026-11-05T15:00:00Z");
    expect(await cuantos(m)).toBe(2);
    expect(await cuantos(m, "2026-09-01", "2026-11-30")).toBe(3);
    expect(await cuantos(otra)).toBe(1);
  });
});

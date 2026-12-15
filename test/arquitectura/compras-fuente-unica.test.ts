import { describe, expect, it } from "vitest";
import { TIPOS_DE_MEDIO } from "../../src/modulos/caja/estados";
import { compararCentros } from "../../src/modulos/saldos_de_partes/publico";
import { repartoDelGasto } from "../../src/modulos/compras/dominio/reparto-del-gasto";
import { MEDIOS_DE_PAGO } from "../../src/modulos/compras/dominio/pago";
import { CODIGO_DE_TIPO_DE_COMPROBANTE } from "../../src/modulos/fiscal/dominio/codigos-de-arca";
import { CODIGOS_DE_ALICUOTA } from "../../src/modulos/fiscal/dominio/alicuota";
import { CONDICIONES_DE_IVA } from "../../src/modulos/fiscal/dominio/emisor";
import { TIPOS_DE_COMPROBANTE } from "../../src/modulos/fiscal/dominio/comprobante-emitido";
import {
  NIVELES_DE_COMPRA,
  SELLO_DE_NIVEL_DEL_GASTO,
  SELLOS_DE_NIVEL_DEL_COMPROBANTE,
} from "../../src/modulos/compras/dominio/niveles";
import { CONDICIONES_DE_IVA_DE_LA_EMPRESA } from "../../src/modulos/compras/dominio/comprobante";
import { TIPOS_DE_COMPROBANTE_DE_PROVEEDOR } from "../../src/modulos/compras/dominio/comprobante";
import {
  FICHA_DE_TIPO_DE_COMPROBANTE_T,
  TIPOS_DE_COMPROBANTE_T,
} from "../../src/primitivas/comprobante-fiscal/tipos-de-factura-t";
import {
  ALICUOTAS_DE_COMPROBANTE,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  TIPOS_DE_COMPROBANTE_FISCAL,
} from "../../src/primitivas/comprobante-fiscal/tipos-de-comprobante";

/**
 * D-E9-9: compras no importa `fiscal` (la regla de módulos lo prohíbe), así que los nueve tipos de comprobante con su código de ARCA y las ocho alícuotas viven en la
 * primitiva `comprobante-fiscal` (CVC-0a: la usan Compras y los comprobantes de venta cargados) y `fiscal` conserva los suyos. Esta prueba, que SÍ puede importar los dos lados,
 * falla si la primitiva y el original difieren: una sola fuente de verdad con un chequeo mecánico (E9 §6, H-9). Previene: una letra o una alícuota nueva en el facturador que
 * quien carga comprobantes no reconozca, o un código de ARCA distinto. Lo mismo vale para los medios de pago de caja y las condiciones de IVA, que Compras sigue copiando.
 */
describe("la primitiva de comprobantes y compras copian de fiscal y de caja los tipos, las alícuotas y los medios, y la prueba los compara", () => {
  it("los nueve tipos, en el mismo orden", () => {
    expect([...TIPOS_DE_COMPROBANTE_FISCAL]).toEqual([...TIPOS_DE_COMPROBANTE]);
  });
  it("la Factura T y sus notas (DEC-FIS-036) no son de los nueve de Fiscal ni de los de Compras, y su código de ARCA no pisa a ninguno", () => {
    const codigosDeLosNueve = Object.values(CODIGO_DE_TIPO_DE_COMPROBANTE);
    for (const tipo of TIPOS_DE_COMPROBANTE_T) {
      expect((TIPOS_DE_COMPROBANTE as readonly string[]).includes(tipo), tipo).toBe(false);
      expect((TIPOS_DE_COMPROBANTE_DE_PROVEEDOR as readonly string[]).includes(tipo), tipo).toBe(
        false,
      );
      expect(codigosDeLosNueve).not.toContain(FICHA_DE_TIPO_DE_COMPROBANTE_T[tipo].codigo);
    }
    expect(TIPOS_DE_COMPROBANTE).toHaveLength(9);
    expect(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR).toHaveLength(9);
  });
  it("el código de ARCA de cada tipo", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE) {
      expect(FICHA_DE_TIPO_DE_COMPROBANTE[tipo].codigo, tipo).toBe(
        CODIGO_DE_TIPO_DE_COMPROBANTE[tipo],
      );
    }
  });
  it("la letra de cada tipo sale del final de su nombre", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE) {
      expect(FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra).toBe(tipo.slice(-1));
    }
  });
  it("las ocho alícuotas, en el mismo orden", () => {
    expect([...ALICUOTAS_DE_COMPROBANTE]).toEqual([...CODIGOS_DE_ALICUOTA]);
  });
  it("los medios de pago son los tipos de medio de caja, en el mismo orden", () => {
    expect([...MEDIOS_DE_PAGO]).toEqual([...TIPOS_DE_MEDIO]);
  });
  it("las condiciones de la empresa frente al IVA son las del emisor de fiscal, en el mismo orden (DEC-0322)", () => {
    expect([...CONDICIONES_DE_IVA_DE_LA_EMPRESA]).toEqual([...CONDICIONES_DE_IVA]);
  });
  it("el sello de nivel del comprobante es la lista de niveles de compra más GASTO, y GASTO nunca es un nivel de operación (0129)", () => {
    expect([...SELLOS_DE_NIVEL_DEL_COMPROBANTE]).toEqual([...NIVELES_DE_COMPRA, "GASTO"]);
    expect(SELLO_DE_NIVEL_DEL_GASTO).toBe("GASTO");
    expect((NIVELES_DE_COMPRA as readonly string[]).includes(SELLO_DE_NIVEL_DEL_GASTO)).toBe(false);
  });
  it("el reparto de un gasto ordena las sucursales como el libro de saldos (`compararCentros`): id ascendente, «sin sucursal» al final", () => {
    const ids = [
      "00000000-0000-4000-8000-00000000000c",
      null,
      "00000000-0000-4000-8000-00000000000a",
      "00000000-0000-4000-8000-00000000000b",
    ];
    const r = repartoDelGasto(
      [],
      ids.map((sucursalId) => ({ sucursalId, porcentaje: "25" })),
    );
    expect(r.ok && r.valor.map((p) => p.sucursalId)).toEqual([...ids].sort(compararCentros));
  });
});

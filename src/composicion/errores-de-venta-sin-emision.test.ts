import { describe, expect, it } from "vitest";
import { CODIGOS_PUBLICOS } from "../capacidades/experiencia/respuesta";
import { traducirErrorDeVentaSinEmision } from "./errores-de-venta-sin-emision";

const GENERICO = { codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" };

describe("traducirErrorDeVentaSinEmision", () => {
  it("el número de un punto externo que ya es el de un punto del sistema sale con su texto propio (F8)", () => {
    expect(traducirErrorDeVentaSinEmision("PUNTO_DEL_SISTEMA_ACTIVO")).toEqual({
      codigo: "VENTA_SIN_EMISION_PUNTO_DEL_SISTEMA",
    });
  });

  it("el concepto con nombre repetido sale con su texto propio", () => {
    expect(traducirErrorDeVentaSinEmision("CONCEPTO_YA_EXISTE")).toEqual({
      codigo: "VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE",
    });
  });

  it("un número ya cargado en el punto y tipo sale con su texto propio (f7), no con el genérico", () => {
    expect(traducirErrorDeVentaSinEmision("NUMERO_YA_CARGADO")).toEqual({
      codigo: "VENTA_SIN_EMISION_NUMERO_YA_CARGADO",
    });
  });

  it.each([
    ["VERSION_DESACTUALIZADA", "FISCAL_VERSION_DESACTUALIZADA"],
    ["FACTURA_CON_NOTAS_VIGENTES", "VENTA_SIN_EMISION_FACTURA_CON_NOTAS"],
    ["COMPROBANTE_ANULADO", "VENTA_SIN_EMISION_YA_ANULADO"],
  ])("%s (corregir y anular) sale con su código propio", (error, codigo) => {
    expect(traducirErrorDeVentaSinEmision(error)).toEqual({ codigo });
  });

  it.each(["COBRO_ANULADO", "COBRO_DEVUELTO", "COBRO_EXCEDIDO", "COBRO_EXCEDE_EL_TOTAL"])(
    "%s: el cobro cambió mientras se miraba, y lo dice",
    (error) => {
      expect(traducirErrorDeVentaSinEmision(error)).toEqual({
        codigo: "FISCAL_VERSION_DESACTUALIZADA",
      });
    },
  );

  it.each([
    "PUNTO_YA_EXISTE",
    "PUNTO_NUMERO_INVALIDO",
    "SUCURSAL_FUERA_DE_ALCANCE",
    "EMISOR_NO_ENCONTRADO",
    "NUMERO_INICIAL_CONGELADO",
    "CONCEPTO_NOMBRE_INVALIDO",
    "ALICUOTA_INVALIDA",
    "LIMITE_INVALIDO",
    "CURSOR_INVALIDO",
    "FILTRO_INVALIDO",
  ])("%s sale como el genérico", (error) => {
    expect(traducirErrorDeVentaSinEmision(error)).toEqual(GENERICO);
  });

  it("un error con forma de objeto (la perilla del plan, etc.) sale como el genérico, sin sus datos", () => {
    expect(traducirErrorDeVentaSinEmision({ error: "FUNCION_NO_INCLUIDA", perilla: "x" })).toEqual(
      GENERICO,
    );
  });

  it.each(Object.keys(CODIGOS_PUBLICOS))(
    "el código público %s (el guard, la sesión, otros módulos) pasa sin cambios",
    (codigo) => {
      expect(traducirErrorDeVentaSinEmision(codigo)).toBe(codigo);
    },
  );

  it("un texto que no es ni del módulo ni un código público es el genérico", () => {
    expect(traducirErrorDeVentaSinEmision("ALGO_QUE_NO_EXISTE")).toEqual(GENERICO);
  });
});

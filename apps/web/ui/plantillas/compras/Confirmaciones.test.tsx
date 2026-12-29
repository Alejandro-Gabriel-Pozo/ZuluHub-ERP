import { describe, expect, it } from "vitest";
import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import { conConfirmado, confirmadoDe, esAvisoConfirmable } from "./confirmaciones-de-carga.cliente";

const DIFERENCIA = {
  codigo: "COMPRAS_DIFERENCIA_SIN_CONFIRMAR",
  clave: "compras.error.diferencia_a_revisar",
  presentacion: "AVISO",
  parametros: { importe: "400.00" },
} as ErrorPublico;

describe("Confirmaciones de la carga (DEC-COM-274)", () => {
  it("del aviso sale el importe que avisó el servidor; de cualquier otro error, nada", () => {
    expect(confirmadoDe(DIFERENCIA)).toEqual({ diferencia: "400.00" });
    expect(confirmadoDe(errorDeCodigo("COMPRAS_REMITO_REPETIDO"))).toEqual({});
    expect(confirmadoDe(null)).toEqual({});
    expect(esAvisoConfirmable(errorDeCodigo("COMPRAS_REMITO_REPETIDO"))).toBe(false);
  });

  it("lo confirmado va dentro de su parte y sin nada confirmado el pedido no cambia", () => {
    const pedido = { proveedorId: "p", factura: { numero: 1 } };
    expect(conConfirmado(pedido, "factura", {})).toBe(pedido);
    expect(conConfirmado(pedido, "factura", { diferencia: "1.00" })).toEqual({
      proveedorId: "p",
      factura: { numero: 1, confirmado: { diferencia: "1.00" } },
    });
    expect(conConfirmado({ factura: undefined }, "factura", { diferencia: "1.00" })).toEqual({
      factura: undefined,
    });
  });
});

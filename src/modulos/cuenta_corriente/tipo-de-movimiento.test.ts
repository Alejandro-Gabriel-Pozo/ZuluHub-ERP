import { describe, expect, it } from "vitest";
import { CLASES_DE_ASIENTO } from "../saldos_de_partes/publico";
import { tipoDeMovimiento, type TipoDeMovimiento } from "./tipo-de-movimiento";

/**
 * El nombre de cada movimiento de la cuenta del cliente. Previene: que un movimiento que la base admite salga «—» sin que nadie lo haya decidido. La lista de las que quedan sin nombre es explícita:
 * sumar una clase de asiento obliga a darle nombre o a declararla acá.
 */
const ESPERADO: Readonly<Record<string, readonly [TipoDeMovimiento, TipoDeMovimiento]>> = {
  CARGO_DE_VENTA_A_CUENTA: ["VENTA_A_CUENTA", "VENTA_ANULADA"],
  COBRANZA: ["COBRANZA", "COBRANZA_ANULADA"],
  CREDITO_A_FAVOR: ["SALDO_A_FAVOR", "COBRANZA_ANULADA"],
  CARGO_DE_FACTURA_A_CUENTA: ["FACTURA_A_CUENTA", "COMPROBANTE_ANULADO"],
  NOTA_DE_CREDITO_DE_VENTA: ["NOTA_DE_CREDITO", "COMPROBANTE_ANULADO"],
  COMPENSACION: ["COMPENSACION", "COMPROBANTE_ANULADO"],
  SALDO_INICIAL: ["SALDO_INICIAL", "SALDO_INICIAL_ANULADO"],
};
/** Sin nombre aprobado todavía. */
const SIN_NOMBRE = ["AJUSTE_DE_SALDO", "SENA", "DEVOLUCION_DE_SENA", "PENALIDAD_DE_RESERVA"];

describe("tipo de movimiento de la cuenta del cliente", () => {
  const aCobrar = CLASES_DE_ASIENTO.filter((c) => c.sentido === "A_COBRAR").map((c) => c.clase);

  it("cada clase a cobrar tiene su nombre o figura como sin nombre; nada queda en el medio", () => {
    expect([...Object.keys(ESPERADO), ...SIN_NOMBRE].sort()).toEqual([...aCobrar].sort());
  });

  it("el original y su anulación dan el nombre que corresponde", () => {
    for (const [clase, [original, anulacion]] of Object.entries(ESPERADO)) {
      expect([tipoDeMovimiento(clase, "ORIGINAL"), tipoDeMovimiento(clase, "ANULACION")]).toEqual([
        original,
        anulacion,
      ]);
    }
  });

  it("las que no tienen nombre y una clase desconocida son OTRO", () => {
    for (const clase of [...SIN_NOMBRE, "ALGO_NUEVO"]) {
      expect(tipoDeMovimiento(clase, "ORIGINAL")).toBe("OTRO");
      expect(tipoDeMovimiento(clase, "ANULACION")).toBe("OTRO");
    }
  });
});

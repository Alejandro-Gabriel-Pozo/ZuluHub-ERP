import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CONDICIONES_DE_VENTA,
  condicionesDeVentaValidas,
  esCondicionDeVenta,
} from "./condicion-de-venta";

/**
 * La condición de venta (DEC-FIS-045): lista cerrada de RCEL, selección múltiple, no vacía, sin repetidos y normalizada al orden canónico.
 * Previene: un comprobante sin condición, con un valor que RCEL no tiene, o dos huellas de idempotencia para lo mismo tildado en otro orden.
 */
describe("condición de venta", () => {
  it("la lista es la de RCEL, en su orden (captura del paso 2)", () => {
    expect(CONDICIONES_DE_VENTA).toEqual([
      "CONTADO",
      "TARJETA_DEBITO",
      "TARJETA_CREDITO",
      "CUENTA_CORRIENTE",
      "CHEQUE",
      "TRANSFERENCIA_BANCARIA",
      "OTRA",
      "OTROS_MEDIOS_ELECTRONICOS",
    ]);
  });

  it("una sola condición pasa tal cual", () => {
    for (const c of CONDICIONES_DE_VENTA) {
      expect(condicionesDeVentaValidas([c])).toEqual({ ok: true, valor: [c] });
    }
  });

  it("varias se ordenan como la lista, no como se tildaron", () => {
    expect(condicionesDeVentaValidas(["OTRA", "CHEQUE", "CONTADO"])).toEqual({
      ok: true,
      valor: ["CONTADO", "CHEQUE", "OTRA"],
    });
  });

  it("vacía, repetida o fuera de la lista se rechaza", () => {
    const invalida = { ok: false, error: "CONDICION_DE_VENTA_INVALIDA" };
    expect(condicionesDeVentaValidas([])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["CONTADO", "CONTADO"])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["CONTADO", "CHEQUE", "CONTADO"])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["EFECTIVO"])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["contado"])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["CONTADO", ""])).toEqual(invalida);
    expect(condicionesDeVentaValidas(["Contado"])).toEqual(invalida);
  });

  it("esCondicionDeVenta solo acepta los códigos de la lista", () => {
    expect(esCondicionDeVenta("CHEQUE")).toBe(true);
    expect(esCondicionDeVenta("CHEQUES")).toBe(false);
    expect(esCondicionDeVenta("")).toBe(false);
  });

  it("propiedad: cualquier subconjunto no vacío, en cualquier orden, da el mismo resultado canónico", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(...CONDICIONES_DE_VENTA), { minLength: 1 }),
        (elegidas) => {
          const r = condicionesDeVentaValidas(elegidas);
          const invertida = condicionesDeVentaValidas([...elegidas].reverse());
          expect(r).toEqual(invertida);
          if (!r.ok) throw new Error("debía ser válida");
          expect(r.valor).toEqual(CONDICIONES_DE_VENTA.filter((c) => elegidas.includes(c)));
        },
      ),
    );
  });
});

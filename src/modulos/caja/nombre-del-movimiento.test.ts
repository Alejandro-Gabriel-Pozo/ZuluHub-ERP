import { describe, expect, it } from "vitest";
import { CLASES_DE_MOVIMIENTO } from "./estados";
import {
  NOMBRES_DE_MOVIMIENTO,
  ORIGENES_DE_COBRO,
  ORIGENES_DE_EGRESO,
  ORIGENES_DE_INGRESO,
  nombreDelMovimiento,
} from "./nombre-del-movimiento";

/**
 * El nombre de un movimiento en la lista de la caja (PR-CAJ-2, F-06). Previene: que un pago a un proveedor salga como `EGRESO_MANUAL`, que una devolución salga como «Salida de dinero» y que una clase
 * u origen nuevos queden sin nombre (las tablas son exhaustivas por tipo; esta prueba recorre todas las combinaciones).
 */
describe("nombreDelMovimiento", () => {
  it("un egreso se nombra por su origen; sin origen es un egreso manual", () => {
    expect(nombreDelMovimiento("EGRESO_MANUAL", "PAGO_A_PROVEEDOR")).toBe("PAGO_A_PROVEEDOR");
    expect(nombreDelMovimiento("EGRESO_MANUAL", "SALIDA_DE_DINERO")).toBe("SALIDA_DE_DINERO");
    expect(nombreDelMovimiento("EGRESO_MANUAL", "DEVOLUCION")).toBe("DEVOLUCION");
    expect(nombreDelMovimiento("EGRESO_MANUAL", null)).toBe("EGRESO_MANUAL");
  });

  it("un ingreso por el reintegro de un proveedor se nombra por su origen; sin origen es un ingreso manual", () => {
    expect(nombreDelMovimiento("INGRESO_MANUAL", "REINTEGRO_DE_PROVEEDOR")).toBe(
      "REINTEGRO_DE_PROVEEDOR",
    );
    expect(nombreDelMovimiento("INGRESO_MANUAL", null)).toBe("INGRESO_MANUAL");
  });

  it("un origen de otro sentido no cambia el nombre: ni un egreso con origen de ingreso ni un ingreso con origen de egreso", () => {
    expect(nombreDelMovimiento("EGRESO_MANUAL", "REINTEGRO_DE_PROVEEDOR")).toBe("EGRESO_MANUAL");
    for (const origen of ORIGENES_DE_EGRESO) {
      expect(nombreDelMovimiento("INGRESO_MANUAL", origen)).toBe("INGRESO_MANUAL");
    }
  });

  it("el cobro de un ingreso de dinero se llama así; el origen de un cobro no le cambia el nombre a otra clase", () => {
    expect(nombreDelMovimiento("COBRO", "INGRESO_DE_DINERO")).toBe("INGRESO_DE_DINERO");
    expect(nombreDelMovimiento("COBRO", null)).toBe("COBRO");
    for (const clase of CLASES_DE_MOVIMIENTO.filter((c) => c !== "COBRO")) {
      expect(nombreDelMovimiento(clase, "INGRESO_DE_DINERO")).toBe(clase);
    }
  });

  it("las demás clases se nombran por sí mismas y el origen no les cambia el nombre", () => {
    for (const clase of CLASES_DE_MOVIMIENTO.filter(
      (c) => c !== "EGRESO_MANUAL" && c !== "INGRESO_MANUAL",
    )) {
      expect(nombreDelMovimiento(clase, null)).toBe(clase);
      for (const origen of [...ORIGENES_DE_EGRESO, ...ORIGENES_DE_INGRESO]) {
        expect(nombreDelMovimiento(clase, origen)).toBe(clase);
      }
    }
  });

  it("toda combinación de clase y origen tiene un nombre de la lista cerrada", () => {
    for (const clase of CLASES_DE_MOVIMIENTO) {
      for (const origen of [
        null,
        ...ORIGENES_DE_EGRESO,
        ...ORIGENES_DE_INGRESO,
        ...ORIGENES_DE_COBRO,
      ]) {
        expect(NOMBRES_DE_MOVIMIENTO).toContain(nombreDelMovimiento(clase, origen));
      }
    }
  });

  it("la lista de nombres no tiene repetidos y cubre cada clase y cada origen", () => {
    expect(new Set(NOMBRES_DE_MOVIMIENTO).size).toBe(NOMBRES_DE_MOVIMIENTO.length);
    for (const nombre of [
      ...CLASES_DE_MOVIMIENTO,
      ...ORIGENES_DE_EGRESO,
      ...ORIGENES_DE_INGRESO,
      ...ORIGENES_DE_COBRO,
    ]) {
      expect(NOMBRES_DE_MOVIMIENTO).toContain(nombre);
    }
  });
});

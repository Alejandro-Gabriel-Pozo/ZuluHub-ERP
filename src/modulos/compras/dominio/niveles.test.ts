import { describe, expect, it } from "vitest";
import {
  CLASES_DE_COMPROBANTE_DE_PROVEEDOR,
  NIVEL_INICIAL_DE_COMPRA,
  NIVELES_DE_COMPRA,
  NIVELES_ESTANDAR_DE_COMPRA,
  PERILLA_DEL_NIVEL,
  claseDeComprobante,
  SELLO_DE_NIVEL_DEL_GASTO,
  SELLOS_DE_NIVEL_DEL_COMPROBANTE,
  esNivelDeCompra,
  esSelloDeNivelDelComprobante,
  estadoDerivadoDeCompra,
} from "./niveles";

describe("niveles de compra", () => {
  it("los cuatro, el inicial es N1 y solo N3 y N4 piden perilla", () => {
    expect([...NIVELES_DE_COMPRA]).toEqual([
      "COMPRA_SIMPLE",
      "CON_COMPROBANTE",
      "RECEPCION_SEPARADA",
      "TRES_VIAS",
    ]);
    expect(NIVEL_INICIAL_DE_COMPRA).toBe("COMPRA_SIMPLE");
    expect(PERILLA_DEL_NIVEL).toEqual({
      COMPRA_SIMPLE: null,
      CON_COMPROBANTE: null,
      RECEPCION_SEPARADA: "recepcion_separada",
      TRES_VIAS: "conciliacion_de_tres_vias",
    });
    for (const n of NIVELES_DE_COMPRA) expect(esNivelDeCompra(n)).toBe(true);
    for (const n of ["N1", "", "compra_simple"]) expect(esNivelDeCompra(n)).toBe(false);
  });
});

describe("niveles que se eligen desde la pantalla", () => {
  it("solo N1 y N2 (los estándar, sin perilla), en ese orden: N3 y N4 son de la fase 5 y no se ofrecen", () => {
    expect([...NIVELES_ESTANDAR_DE_COMPRA]).toEqual(["COMPRA_SIMPLE", "CON_COMPROBANTE"]);
    for (const n of NIVELES_ESTANDAR_DE_COMPRA) expect(PERILLA_DEL_NIVEL[n]).toBeNull();
    for (const n of NIVELES_DE_COMPRA.filter((x) => !NIVELES_ESTANDAR_DE_COMPRA.includes(x))) {
      expect(PERILLA_DEL_NIVEL[n]).not.toBeNull();
    }
  });
});

describe("clase de comprobante", () => {
  it("sin tipo es SIN_COMPROBANTE; con tipo, la del tipo", () => {
    expect([...CLASES_DE_COMPROBANTE_DE_PROVEEDOR]).toEqual([
      "SIN_COMPROBANTE",
      "FACTURA",
      "NOTA_DE_DEBITO",
      "NOTA_DE_CREDITO",
    ]);
    expect(claseDeComprobante(null)).toBe("SIN_COMPROBANTE");
    expect(claseDeComprobante("FACTURA_C")).toBe("FACTURA");
    expect(claseDeComprobante("NOTA_DEBITO_A")).toBe("NOTA_DE_DEBITO");
    expect(claseDeComprobante("NOTA_CREDITO_B")).toBe("NOTA_DE_CREDITO");
  });
});

describe("estadoDerivadoDeCompra (S-12)", () => {
  it("anulada, recibida sin facturar y recibida y facturada", () => {
    expect(estadoDerivadoDeCompra("ANULADA", "REGISTRADO")).toBe("ANULADA");
    expect(estadoDerivadoDeCompra("ANULADA", null)).toBe("ANULADA");
    expect(estadoDerivadoDeCompra("CONFIRMADA", null)).toBe("RECIBIDA_SIN_FACTURAR");
    expect(estadoDerivadoDeCompra("CONFIRMADA", "ANULADO")).toBe("RECIBIDA_SIN_FACTURAR");
    expect(estadoDerivadoDeCompra("CONFIRMADA", "REGISTRADO")).toBe("RECIBIDA_Y_FACTURADA");
  });
});

describe("el sello de nivel del comprobante (0129)", () => {
  it("son los cuatro niveles más GASTO; GASTO no es un nivel de operación", () => {
    expect(SELLO_DE_NIVEL_DEL_GASTO).toBe("GASTO");
    expect([...SELLOS_DE_NIVEL_DEL_COMPROBANTE]).toEqual([
      "COMPRA_SIMPLE",
      "CON_COMPROBANTE",
      "RECEPCION_SEPARADA",
      "TRES_VIAS",
      "GASTO",
    ]);
    expect(esNivelDeCompra("GASTO")).toBe(false);
    expect(NIVELES_ESTANDAR_DE_COMPRA).not.toContain("GASTO");
  });

  it("el sello acepta los cuatro niveles y GASTO, y nada más (ni otra mayúscula ni vacío)", () => {
    for (const n of [...NIVELES_DE_COMPRA, "GASTO"])
      expect(esSelloDeNivelDelComprobante(n)).toBe(true);
    for (const n of ["gasto", "Gasto", "", "SERVICIOS", "N1", "GASTO "]) {
      expect(esSelloDeNivelDelComprobante(n), n).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import { valoresDeVenta } from "./valores-de-venta";

/**
 * Precio sin IVA, food cost y margen: cálculo exacto con UN redondeo al final (importes a 2 decimales, porcentajes a 1, mitad hacia arriba y simétrica). Cada caso trae su cuenta hecha a mano.
 * Previene: un food cost calculado sobre el precio con IVA, un redondeo intermedio, un número de coma flotante, un costo mayor que el precio mostrado como cero o recortado en 100, y una división por cero.
 */
const COSTO = "3850.000000";

describe("valoresDeVenta: los casos de la maqueta aprobada (costo $ 3.850)", () => {
  it("precio con IVA 12.100 al 21 %: sin IVA 10.000; food cost 38,5 %; margen 6.150 (61,5 %)", () => {
    expect(valoresDeVenta(COSTO, "12100.000000", "21")).toEqual({
      precioSinIva: "10000.00",
      foodCost: "38.5",
      margen: "6150.00",
      margenPorcentaje: "61.5",
    });
  });

  it("sin IVA (0 %): el precio sin IVA es el precio; 3850 ÷ 9000 = 42,777… → 42,8; margen 5150 → 57,2", () => {
    expect(valoresDeVenta(COSTO, "9000.000000", "0")).toEqual({
      precioSinIva: "9000.00",
      foodCost: "42.8",
      margen: "5150.00",
      margenPorcentaje: "57.2",
    });
  });

  it("costo mayor que el precio: food cost sobre 100, margen negativo con su signo (nunca cero ni recortado)", () => {
    // 4500 ÷ 1,21 = 3719,0082… → 3719,01; 3850 ÷ 3719,0082… = 103,52… → 103,5; margen −130,99…; −3,52… → −3,5.
    expect(valoresDeVenta(COSTO, "4500.000000", "21")).toEqual({
      precioSinIva: "3719.01",
      foodCost: "103.5",
      margen: "-130.99",
      margenPorcentaje: "-3.5",
    });
  });
});

describe("valoresDeVenta: cada alícuota", () => {
  it.each([
    ["21", "1210.000000", "1000.00"],
    ["10.5", "1210.000000", "1095.02"],
    ["27", "1270.000000", "1000.00"],
    ["5", "1050.000000", "1000.00"],
    ["2.5", "1025.000000", "1000.00"],
    ["21.0000", "1210.000000", "1000.00"],
  ])("al %s %% el precio %s sin IVA es %s", (iva, precio, sinIva) => {
    expect(valoresDeVenta("100.000000", precio, iva)?.precioSinIva).toBe(sinIva);
  });
});

describe("valoresDeVenta: un solo redondeo, mitad hacia arriba y simétrica", () => {
  it("importe: 0,005 sube a 0,01 y −0,005 baja a −0,01", () => {
    expect(valoresDeVenta("0.000000", "0.005000", "0")).toMatchObject({
      precioSinIva: "0.01",
      margen: "0.01",
    });
    expect(valoresDeVenta("0.015000", "0.010000", "0")).toMatchObject({
      precioSinIva: "0.01",
      margen: "-0.01",
    });
  });

  it("importe: por debajo de la mitad no sube (0,004 → 0,00) y por encima sí (0,006 → 0,01)", () => {
    expect(valoresDeVenta("0.000000", "0.004000", "0")?.precioSinIva).toBe("0.00");
    expect(valoresDeVenta("0.000000", "0.006000", "0")?.precioSinIva).toBe("0.01");
  });

  it("porcentaje: 0,05 sube a 0,1 y −0,05 baja a −0,1; 0,045 queda en 0,0", () => {
    expect(valoresDeVenta("1.000000", "2000.000000", "0")?.foodCost).toBe("0.1");
    expect(valoresDeVenta("2001.000000", "2000.000000", "0")?.margenPorcentaje).toBe("-0.1");
    expect(valoresDeVenta("0.900000", "2000.000000", "0")?.foodCost).toBe("0.0");
  });

  it("porcentaje: −0,04 no deja un «-0.0»", () => {
    // margen −0,8 sobre 2000 = −0,04 %.
    expect(valoresDeVenta("2000.800000", "2000.000000", "0")?.margenPorcentaje).toBe("0.0");
  });

  it("no redondea en el medio: el margen sale del precio sin IVA exacto, no del redondeado", () => {
    // precio sin IVA exacto 3719,008264…; costo 3719,00: margen 0,008264… → 0,01 (con el precio ya redondeado, 3719,01 − 3719,00, también daría 0,01).
    // Con costo 3719,01: exacto −0,001735… → −0,00 → «0.00»; con el precio redondeado daría 0,00 igual. Se distingue con el porcentaje:
    // margen exacto 0,008264… ÷ 3719,008264… × 100 = 0,000222… → 0,0.
    expect(valoresDeVenta("3719.000000", "4500.000000", "21")).toMatchObject({
      margen: "0.01",
      margenPorcentaje: "0.0",
    });
    // 4,545454… % exacto vs. 4,5 con el precio redondeado: costo 100, precio con IVA 121,1 al 21 % → sin IVA exacto 100,0826446…
    expect(valoresDeVenta("95.000000", "121.100000", "21")).toMatchObject({
      precioSinIva: "100.08",
      margen: "5.08",
      margenPorcentaje: "5.1",
      foodCost: "94.9",
    });
  });
});

describe("valoresDeVenta: bordes", () => {
  it("costo igual al precio sin IVA: food cost 100, margen cero", () => {
    expect(valoresDeVenta("1000.000000", "1210.000000", "21")).toEqual({
      precioSinIva: "1000.00",
      foodCost: "100.0",
      margen: "0.00",
      margenPorcentaje: "0.0",
    });
  });

  it("costo cero: food cost 0, margen el precio entero", () => {
    expect(valoresDeVenta("0.000000", "1210.000000", "21")).toEqual({
      precioSinIva: "1000.00",
      foodCost: "0.0",
      margen: "1000.00",
      margenPorcentaje: "100.0",
    });
  });

  it("precio cero: no hay con qué dividir → null (nunca un número inventado)", () => {
    expect(valoresDeVenta(COSTO, "0.000000", "21")).toBeNull();
    expect(valoresDeVenta("0.000000", "0", "0")).toBeNull();
  });

  it("el precio más chico que existe (0,000001) todavía se calcula", () => {
    expect(valoresDeVenta("0.000000", "0.000001", "0")).toEqual({
      precioSinIva: "0.00",
      foodCost: "0.0",
      margen: "0.00",
      margenPorcentaje: "100.0",
    });
  });

  it("importes grandes (el tope de la base) no desbordan ni pasan por coma flotante", () => {
    expect(valoresDeVenta("1.000000", "999999999999.999999", "27")).toEqual({
      precioSinIva: "787401574803.15",
      foodCost: "0.0",
      margen: "787401574802.15",
      margenPorcentaje: "100.0",
    });
  });

  it("un texto mal formado lanza: lo validan quienes lo arman, no se adivina", () => {
    expect(() => valoresDeVenta("abc", "100", "21")).toThrow();
    expect(() => valoresDeVenta("100", "-1", "21")).toThrow();
    expect(() => valoresDeVenta("100", "100", "abc")).toThrow();
    expect(() => valoresDeVenta("100", "100", "-1")).toThrow();
    expect(() => valoresDeVenta("1.1234567", "100", "21")).toThrow();
  });
});

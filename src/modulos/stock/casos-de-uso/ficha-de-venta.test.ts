import { describe, expect, it, vi } from "vitest";
import type { PrecioDeVentaParaStock } from "../../catalogo/publico";
import type { TxDeConsultasDeStock } from "./contrato";
import { ventaDeLaFicha } from "./ficha-de-venta";

/**
 * El precio sin IVA, el food cost y el margen de la ficha con un lector de precios de mentira: se piden con el contexto exacto (empresa, producto, sucursal y la hora del contexto), solo con el costo completo, y
 * solo se calculan con el precio de UNA unidad del producto (su unidad base, paso 1, con alícuota conocida y precio cargado); en cualquier otro caso, todo «sin dato». Con la base real se prueba en
 * `test/integracion/stock-receta-food-cost.test.ts`.
 */
const SIN_DATO = { precioSinIva: null, foodCost: null, margen: null, margenPorcentaje: null };
const AHORA = new Date("2026-12-02T12:00:00Z");
const contexto = { empresaId: "e-1", ahora: AHORA } as never;
const PRODUCTO = "0d9b7a40-5c1e-4a52-9b6f-3f8d2a1c7e90";
const SUCURSAL = "5b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b";

const BUENO: PrecioDeVentaParaStock = {
  precio: "12100.000000",
  unidadDelPrecioId: "UNIDAD",
  pasoMinimo: "1.0000",
  unidadBaseId: "UNIDAD",
  ivaEnPuntos: "21.0000",
};

function conPrecio(precio: PrecioDeVentaParaStock | null) {
  const precioDeVenta = vi.fn().mockResolvedValue(precio);
  const tx = { productosParaStock: { precioDeVenta } } as unknown as TxDeConsultasDeStock;
  return { tx, precioDeVenta };
}

describe("ventaDeLaFicha", () => {
  it("con precio de una unidad y costo completo: precio sin IVA, food cost y margen; pide el precio con el contexto exacto", async () => {
    const { tx, precioDeVenta } = conPrecio(BUENO);
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, SUCURSAL, "3850.000000")).toEqual({
      precioSinIva: "10000.00",
      foodCost: "38.5",
      margen: "6150.00",
      margenPorcentaje: "61.5",
    });
    expect(precioDeVenta).toHaveBeenCalledTimes(1);
    expect(precioDeVenta).toHaveBeenCalledWith("e-1", PRODUCTO, SUCURSAL, AHORA);
  });

  it("sin sucursal pide el de la empresa (null), nunca «todas»", async () => {
    const { tx, precioDeVenta } = conPrecio(BUENO);
    await ventaDeLaFicha(tx, contexto, PRODUCTO, null, "3850.000000");
    expect(precioDeVenta).toHaveBeenCalledWith("e-1", PRODUCTO, null, AHORA);
  });

  it("con el costo incompleto (null) no se calcula nada y ni siquiera se lee el precio", async () => {
    const { tx, precioDeVenta } = conPrecio(BUENO);
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, null, null)).toEqual(SIN_DATO);
    expect(precioDeVenta).not.toHaveBeenCalled();
  });

  it.each([
    ["el producto nunca tuvo precio", null],
    ["el precio es abierto", { ...BUENO, precio: null }],
    ["no lleva alícuota", { ...BUENO, ivaEnPuntos: null }],
    ["se vende por otra unidad que la base", { ...BUENO, unidadDelPrecioId: "KILOGRAMO" }],
    ["el paso de venta no es 1", { ...BUENO, pasoMinimo: "2.0000" }],
    [
      "el paso de venta es un tercio (no es una fracción permitida)",
      { ...BUENO, pasoMinimo: "0.3333" },
    ],
    ["el paso de venta es 0,1 (tampoco)", { ...BUENO, pasoMinimo: "0.1000" }],
    ["el precio es cero (no hay con qué dividir)", { ...BUENO, precio: "0.000000" }],
  ])("%s: todo «sin dato»", async (_caso, precio) => {
    const { tx } = conPrecio(precio);
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, SUCURSAL, "3850.000000")).toEqual(SIN_DATO);
  });

  it.each(["0.5000", "0.5", "0.2500", "0.1250"])(
    "vendido por fracciones (paso %s: ½, ¼ o ⅛) el food cost se calcula sobre el precio de la unidad entera, igual que con paso 1",
    async (paso) => {
      const { tx } = conPrecio({ ...BUENO, pasoMinimo: paso });
      expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, SUCURSAL, "3850.000000")).toEqual({
        precioSinIva: "10000.00",
        foodCost: "38.5",
        margen: "6150.00",
        margenPorcentaje: "61.5",
      });
    },
  );

  it("el paso fraccionario solo vale con la unidad base: si el precio es por otra unidad (kilo), sigue sin dato aunque el paso sea ½", async () => {
    const { tx } = conPrecio({ ...BUENO, unidadDelPrecioId: "KILOGRAMO", pasoMinimo: "0.5000" });
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, SUCURSAL, "3850.000000")).toEqual(SIN_DATO);
  });

  it("el paso 1 escrito de otra forma (1, 1.0000) se acepta; 1.0001 no", async () => {
    for (const paso of ["1", "1.0000"]) {
      const { tx } = conPrecio({ ...BUENO, pasoMinimo: paso });
      expect((await ventaDeLaFicha(tx, contexto, PRODUCTO, null, "3850.000000")).precioSinIva).toBe(
        "10000.00",
      );
    }
    const { tx } = conPrecio({ ...BUENO, pasoMinimo: "1.0001" });
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, null, "3850.000000")).toEqual(SIN_DATO);
  });

  it("costo mayor que el precio: lo dice con su signo (no «sin dato» ni cero)", async () => {
    const { tx } = conPrecio({ ...BUENO, precio: "4500.000000" });
    expect(await ventaDeLaFicha(tx, contexto, PRODUCTO, null, "3850.000000")).toEqual({
      precioSinIva: "3719.01",
      foodCost: "103.5",
      margen: "-130.99",
      margenPorcentaje: "-3.5",
    });
  });
});

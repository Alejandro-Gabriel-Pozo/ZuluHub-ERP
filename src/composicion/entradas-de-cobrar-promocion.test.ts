import { describe, expect, it } from "vitest";
import { entradaDeCobrarLaVenta, entradaDeVenderACuenta } from "./entradas-de-cobrar";

/**
 * Una promoción en la venta del mostrador (E8-T10, PR-E2a): las dos fronteras que arman `venderYCobrar` y `venderACuenta` aceptan una línea de promoción con su `lineaId`, el combo y sus elecciones,
 * y NADA más: ni precio, ni cantidad, ni claves de más (esquema estricto). Previene: un precio o una cantidad que manda el navegador para una promoción, y una línea que mezcla producto y promoción.
 */
const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const TERCERO = "33333333-3333-4333-8333-333333333333";
const PROMOCION = {
  productoId: OTRO,
  elecciones: [
    { posicion: 1, unidad: 1, opcionIds: [] },
    { posicion: 2, unidad: 1, productoId: TERCERO, opcionIds: [] },
  ],
};
const suelta = { lineaId: ID, productoId: OTRO, opcionIds: [], cantidad: "1" };
const cobrar = (lineas: unknown[]) => ({
  claveIdempotencia: "clave-de-la-pantalla-0001",
  cuentaId: ID,
  ejemplarId: OTRO,
  lineas,
  totalEsperado: { moneda: "ARS", monto: "5500.00" },
  cajaId: ID,
  cobros: [],
});
const aCuenta = (lineas: unknown[]) => ({
  claveIdempotencia: "clave-de-la-pantalla-0001",
  cuentaId: ID,
  ejemplarId: OTRO,
  clienteId: TERCERO,
  lineas,
  totalEsperado: { moneda: "ARS", monto: "5500.00" },
});

describe("cobrar la venta con una promoción", () => {
  it("acepta una promoción junto a un producto suelto y la entrega con la forma del caso de uso", () => {
    const r = entradaDeCobrarLaVenta(cobrar([{ lineaId: OTRO, promocion: PROMOCION }, suelta]));
    expect(r.ok && r.valor.lineas).toEqual([{ lineaId: OTRO, promocion: PROMOCION }, suelta]);
  });

  it.each([
    ["con un precio", { lineaId: OTRO, promocion: PROMOCION, precioUnitario: "1" }],
    ["con una cantidad", { lineaId: OTRO, promocion: PROMOCION, cantidad: "2" }],
    [
      "con el precio dentro de la promoción",
      { lineaId: OTRO, promocion: { ...PROMOCION, precio: "1" } },
    ],
    ["sin el id de la línea", { promocion: PROMOCION }],
    ["mezclada con un producto", { lineaId: OTRO, promocion: PROMOCION, productoId: OTRO }],
    ["sin elecciones", { lineaId: OTRO, promocion: { ...PROMOCION, elecciones: [] } }],
  ])("rechaza una promoción %s", (_caso, linea) => {
    expect(entradaDeCobrarLaVenta(cobrar([linea])).ok).toBe(false);
  });
});

describe("vender a cuenta corriente con una promoción", () => {
  it("acepta la misma línea de promoción y rechaza un precio o una cantidad", () => {
    const buena = { lineaId: OTRO, promocion: PROMOCION };
    expect(entradaDeVenderACuenta(aCuenta([buena])).ok).toBe(true);
    expect(entradaDeVenderACuenta(aCuenta([{ ...buena, cantidad: "3" }])).ok).toBe(false);
    expect(entradaDeVenderACuenta(aCuenta([{ ...buena, precioUnitario: "1" }])).ok).toBe(false);
  });
});

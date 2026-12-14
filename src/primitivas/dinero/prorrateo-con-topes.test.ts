import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../test/propiedades/configuracion";
import { ErrorDeValor } from "../cantidad/errores";
import { importeATexto, importeDesdeTexto } from "./importe";
import { crearImporte } from "./interno";
import { ARS, type Moneda } from "./moneda";
import { prorratearVariosConTopes } from "./prorrateo-con-topes";

const ars = (t: string) => importeDesdeTexto(ARS, t);
const centavos = (u: bigint) => crearImporte(ARS, u);
const textos = (totales: string[], topes: string[]) =>
  prorratearVariosConTopes(totales.map(ars), topes.map(ars)).map((fila) => fila.map(importeATexto));
const unidades = (totales: bigint[], topes: bigint[]) =>
  prorratearVariosConTopes(totales.map(centavos), topes.map(centavos)).map((fila) =>
    fila.map((i) => i.unidades),
  );

function codigoDe(accion: () => unknown): string | undefined {
  try {
    accion();
  } catch (e) {
    if (e instanceof ErrorDeValor) return e.codigo;
    throw e;
  }
  return undefined;
}

describe("prorratearVariosConTopes", () => {
  it("la retención de la maqueta: 2.764,00 sobre 142.800,00 y 41.500,00 da 2.141,62 y 622,38 (el sobrante, a la primera)", () => {
    expect(textos(["2764.00"], ["142800.00", "41500.00"])).toEqual([["2141.62", "622.38"]]);
  });

  it("cada total se reparte por separado contra los mismos topes", () => {
    expect(unidades([300n, 200n], [600n, 400n])).toEqual([
      [180n, 120n],
      [120n, 80n],
    ]);
  });

  it("el sobrante del redondeo va al primero aunque su resto sea menor, y puede ser más de un centavo", () => {
    expect(unidades([1n], [100n, 101n])).toEqual([[1n, 0n]]);
    expect(unidades([5n], [100n, 100n, 100n])).toEqual([[3n, 1n, 1n]]);
  });

  it("lo que pasa el tope de un destino se corre de a un centavo al primero con lugar, empezando por el último total", () => {
    // Dos totales de 0,01 sobre tres topes de 0,01: cada uno solo iría al primero, que admite 0,01.
    expect(unidades([1n, 1n], [1n, 1n, 1n])).toEqual([
      [1n, 0n, 0n],
      [0n, 1n, 0n],
    ]);
    // Un total: pisos 0 / 99 / 99 y sobrante 2 al primero, que admite 1; el otro centavo va al segundo.
    expect(unidades([200n], [1n, 100n, 100n])).toEqual([[1n, 100n, 99n]]);
  });

  it("salta los totales que no tienen nada en el destino y los destinos llenos", () => {
    // Tres totales: el último es cero (no se toca); los dos primeros caen enteros en A, que admite 1.
    expect(unidades([2n, 1n, 0n], [1n, 1n, 1n])).toEqual([
      [1n, 0n, 1n],
      [0n, 1n, 0n],
      [0n, 0n, 0n],
    ]);
    // Tres totales de 2 sobre tres topes de 2: los tres al primero; el exceso sale del último total (llena B) y después del segundo (llena C).
    expect(unidades([2n, 2n, 2n], [2n, 2n, 2n])).toEqual([
      [2n, 0n, 0n],
      [0n, 0n, 2n],
      [0n, 2n, 0n],
    ]);
  });

  it("sin totales, nada; sin topes y totales en cero, filas vacías; un tope en cero no recibe", () => {
    expect(unidades([], [5n])).toEqual([]);
    expect(unidades([], [])).toEqual([]);
    expect(unidades([0n], [])).toEqual([[]]);
    expect(unidades([3n], [0n, 4n])).toEqual([[0n, 3n]]);
  });

  it("los totales justo iguales a los topes los llenan exactos; un centavo de más es FUERA_DE_RANGO", () => {
    expect(unidades([7n], [3n, 4n])).toEqual([[3n, 4n]]);
    expect(codigoDe(() => unidades([8n], [3n, 4n]))).toBe("FUERA_DE_RANGO");
    expect(() => unidades([4n, 4n], [3n, 4n])).toThrow(
      "prorrateo con topes: los totales superan los topes",
    );
  });

  it("un total negativo, un tope negativo o una moneda distinta fallan", () => {
    expect(codigoDe(() => unidades([-1n], [5n]))).toBe("FUERA_DE_RANGO");
    expect(codigoDe(() => unidades([1n], [-1n, 5n]))).toBe("PESOS_INVALIDOS");
    const dolar = crearImporte("USD" as unknown as Moneda, 1n);
    expect(() => prorratearVariosConTopes([dolar], [centavos(5n)])).toThrow();
    expect(() => prorratearVariosConTopes([centavos(1n)], [centavos(5n), dolar])).toThrow();
    expect(() => prorratearVariosConTopes([], [dolar, centavos(5n)])).toThrow();
  });

  it("devuelve importes en la moneda de lo que recibe", () => {
    const usd = "USD" as unknown as Moneda;
    const [[parte]] = prorratearVariosConTopes(
      [crearImporte(usd, 3n)],
      [crearImporte(usd, 9n)],
    ) as [[ReturnType<typeof centavos>]];
    expect(parte.moneda).toBe(usd);
    expect(parte.unidades).toBe(3n);
  });
});

describe("prorratearVariosConTopes: propiedades", () => {
  const caso = fc
    .record({
      topes: fc.array(fc.bigInt({ min: 0n, max: 1_000_000n }), { maxLength: 6 }),
      fracciones: fc.array(fc.bigInt({ min: 0n, max: 1_000n }), { maxLength: 4 }),
    })
    .map(({ topes, fracciones }) => {
      // Totales que entre todos no pasan la suma de los topes.
      const suma = topes.reduce((a, t) => a + t, 0n);
      const cuantos = fracciones.length === 0 ? 1n : BigInt(fracciones.length);
      return { topes, totales: fracciones.map((f) => (suma * f) / (1_000n * cuantos)) };
    });

  it("cada total suma exacto, ningún destino pasa su tope, nada negativo, y cada parte queda cerca de la exacta", () => {
    fc.assert(
      fc.property(caso, ({ totales, topes }) => {
        const partes = unidades(totales, topes);
        expect(partes.length).toBe(totales.length);
        const sumaDeTopes = topes.reduce((a, t) => a + t, 0n);
        for (const [j, fila] of partes.entries()) {
          expect(fila.length).toBe(topes.length);
          expect(fila.reduce((a, x) => a + x, 0n)).toBe(totales[j]);
          expect(fila.every((x) => x >= 0n)).toBe(true);
          for (const [k, x] of fila.entries()) {
            // A lo sumo (destinos + totales) centavos de la parte exacta (con topes en cero, todo es cero).
            const diferencia = x * sumaDeTopes - (totales[j] as bigint) * (topes[k] as bigint);
            const tope = BigInt(topes.length + totales.length) * sumaDeTopes;
            expect(diferencia <= tope && -diferencia <= tope).toBe(true);
          }
        }
        for (const [k, t] of topes.entries()) {
          expect(partes.reduce((a, fila) => a + (fila[k] as bigint), 0n) <= t).toBe(true);
        }
        expect(unidades(totales, topes)).toEqual(partes);
      }),
    );
  });
});

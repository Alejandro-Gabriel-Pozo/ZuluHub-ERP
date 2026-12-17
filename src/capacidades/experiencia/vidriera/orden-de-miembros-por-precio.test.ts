import { describe, expect, it } from "vitest";
import {
  ordenarPorMayorPrecio,
  precioMasAltoDe,
  precioMasBajoDe,
} from "./orden-de-miembros-por-precio";

type V = Readonly<{ id: string; precios: readonly string[] }>;
const ordenar = (vinos: readonly V[]) =>
  ordenarPorMayorPrecio(vinos, (v) => v.precios).map((v) => v.id);

describe("precioMasAltoDe", () => {
  it("toma el más alto, con comparación exacta de decimales", () => {
    expect(precioMasAltoDe(["900.00", "12000.50", "12000.5", "1200.00"])).toBe(12000500000n);
    // Un decimal que un número de coma flotante confundiría: 0.1 + 0.2 no es 0.3, pero acá los textos se comparan exactos.
    expect(precioMasAltoDe(["0.300000", "0.3"])).toBe(300000n);
  });
  it("sin precios, o con textos que no son un importe, no hay precio", () => {
    expect(precioMasAltoDe([])).toBeNull();
    expect(precioMasAltoDe(["", "abc", "-5", "1,50", "1.2345678"])).toBeNull();
  });
  it("el cero es un precio (no «sin precio»): gana contra lo inválido y contra la lista vacía de valores válidos", () => {
    expect(precioMasAltoDe(["0"])).toBe(0n);
    expect(precioMasAltoDe(["0.00", "abc"])).toBe(0n);
    expect(precioMasAltoDe(["abc", "0", "0.000000"])).toBe(0n);
  });
  it("un precio negativo no es un precio de venta", () => {
    expect(precioMasAltoDe(["-1"])).toBeNull();
    expect(precioMasAltoDe(["-1", "2"])).toBe(2000000n);
  });
  it("a igual valor con distinta escritura es el mismo precio, y gana el mayor aunque venga primero o último", () => {
    expect(precioMasAltoDe(["5", "5.0", "5.000000"])).toBe(5000000n);
    expect(precioMasAltoDe(["9", "1", "3"])).toBe(9000000n);
    expect(precioMasAltoDe(["1", "3", "9"])).toBe(9000000n);
  });
  it("un error que no es de valor no se traga (es un defecto, no un dato malo)", () => {
    expect(() => precioMasAltoDe([null as unknown as string])).toThrow(TypeError);
  });
  it("ignora lo inválido y se queda con lo válido", () => {
    expect(precioMasAltoDe(["abc", "10"])).toBe(10000000n);
  });
});

describe("precioMasBajoDe", () => {
  it("devuelve el texto del más bajo, con comparación decimal exacta (no por texto)", () => {
    expect(precioMasBajoDe(["900.00", "12000.50", "1200.00"])).toBe("900.00");
    expect(precioMasBajoDe(["1200", "900"])).toBe("900");
    expect(precioMasBajoDe(["0.300001", "0.3"])).toBe("0.3");
    expect(precioMasBajoDe(["99999999999999999.50", "99999999999999999.25"])).toBe(
      "99999999999999999.25",
    );
  });
  it("el orden de la lista no cambia el valor elegido", () => {
    expect(precioMasBajoDe(["9", "1", "3"])).toBe("1");
    expect(precioMasBajoDe(["1", "3", "9"])).toBe("1");
    expect(precioMasBajoDe(["3", "1", "9"])).toBe("1");
  });
  it("con empates de valor, gana el primero que llegó (determinista)", () => {
    expect(precioMasBajoDe(["5.0", "5", "5.000000"])).toBe("5.0");
    expect(precioMasBajoDe(["7", "5.000000", "5"])).toBe("5.000000");
  });
  it("sin precios, o con textos que no son un importe, o negativos, no hay precio", () => {
    expect(precioMasBajoDe([])).toBeNull();
    expect(precioMasBajoDe(["", "abc", "-5", "1,50", "1.2345678"])).toBeNull();
    expect(precioMasBajoDe(["-1"])).toBeNull();
  });
  it("lo inválido y lo negativo se ignoran; el cero es un precio y gana", () => {
    expect(precioMasBajoDe(["abc", "10", "-3"])).toBe("10");
    expect(precioMasBajoDe(["10", "0", "abc"])).toBe("0");
    expect(precioMasBajoDe(["0.00", "5"])).toBe("0.00");
  });
  it("un error que no es de valor no se traga (es un defecto, no un dato malo)", () => {
    expect(() => precioMasBajoDe([null as unknown as string])).toThrow(TypeError);
  });
});

describe("ordenarPorMayorPrecio", () => {
  it("va de mayor a menor precio", () => {
    expect(
      ordenar([
        { id: "a", precios: ["1000"] },
        { id: "b", precios: ["3000"] },
        { id: "c", precios: ["2000"] },
      ]),
    ).toEqual(["b", "c", "a"]);
  });
  it("con medidas vale la más cara: la botella, no la copa", () => {
    expect(
      ordenar([
        { id: "malbec-reserva", precios: ["1800", "9000"] },
        { id: "malbec-corte", precios: ["1500", "12000"] },
        { id: "rosado", precios: ["7000"] },
      ]),
    ).toEqual(["malbec-corte", "malbec-reserva", "rosado"]);
  });
  it("a igual precio queda el orden de llegada (estable), también con 10.0 y 10", () => {
    expect(
      ordenar([
        { id: "primero", precios: ["10.0"] },
        { id: "mas-caro", precios: ["20"] },
        { id: "segundo", precios: ["10"] },
        { id: "tercero", precios: ["10.00"] },
      ]),
    ).toEqual(["mas-caro", "primero", "segundo", "tercero"]);
  });
  it("los sin precio van al final y entre ellos queda el orden de llegada", () => {
    expect(
      ordenar([
        { id: "sin-1", precios: [] },
        { id: "barato", precios: ["1"] },
        { id: "sin-2", precios: ["x"] },
        { id: "caro", precios: ["5"] },
      ]),
    ).toEqual(["caro", "barato", "sin-1", "sin-2"]);
  });
  it("el cero ordena como un precio: antes que lo que no tiene precio, después de cualquier precio positivo", () => {
    expect(
      ordenar([
        { id: "sin", precios: [] },
        { id: "cero", precios: ["0"] },
        { id: "uno", precios: ["1"] },
      ]),
    ).toEqual(["uno", "cero", "sin"]);
    expect(
      ordenar([
        { id: "cero", precios: ["0"] },
        { id: "sin", precios: [] },
      ]),
    ).toEqual(["cero", "sin"]);
    expect(
      ordenar([
        { id: "uno", precios: ["1"] },
        { id: "sin", precios: [] },
        { id: "cero", precios: ["0.00"] },
      ]),
    ).toEqual(["uno", "cero", "sin"]);
  });
  it("con dos elementos, en cualquier orden de llegada: el más caro primero y los empates y los sin precio en el orden de llegada", () => {
    const a: V = { id: "a", precios: ["10"] };
    const b: V = { id: "b", precios: ["20"] };
    const c: V = { id: "c", precios: ["10.0"] };
    const x: V = { id: "x", precios: [] };
    const y: V = { id: "y", precios: ["no"] };
    expect(ordenar([a, b])).toEqual(["b", "a"]);
    expect(ordenar([b, a])).toEqual(["b", "a"]);
    expect(ordenar([a, c])).toEqual(["a", "c"]);
    expect(ordenar([c, a])).toEqual(["c", "a"]);
    expect(ordenar([x, y])).toEqual(["x", "y"]);
    expect(ordenar([y, x])).toEqual(["y", "x"]);
    expect(ordenar([x, a])).toEqual(["a", "x"]);
    expect(ordenar([a, x])).toEqual(["a", "x"]);
  });
  it("contra una referencia independiente, con listas largas (varias pasadas del algoritmo de ordenamiento), muchos empates y muchos sin precio", () => {
    let semilla = 12345;
    const siguiente = (tope: number): number => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      return semilla % tope;
    };
    const escrituras = ["0", "5", "5.00", "10", "10.0", "10.000000", "20", "1999.99", "x", ""];
    for (const largo of [3, 7, 33, 100, 257]) {
      const lista: V[] = Array.from({ length: largo }, (_, i) => {
        const cuantos = siguiente(3);
        return {
          id: `m${i}`,
          precios: Array.from(
            { length: cuantos },
            () => escrituras[siguiente(escrituras.length)] as string,
          ),
        };
      });
      // Referencia: se agrupa por valor exacto (sin ordenar con el mismo comparador) y se recorre de mayor a menor.
      const valor = (v: V): bigint | null => precioMasAltoDe(v.precios);
      const grupos = new Map<string, V[]>();
      for (const v of lista) {
        const k = valor(v);
        const clave = k === null ? "sin" : k.toString();
        grupos.set(clave, [...(grupos.get(clave) ?? []), v]);
      }
      const claves = [...grupos.keys()].filter((k) => k !== "sin");
      const esperada: string[] = [];
      while (claves.length > 0) {
        let mayor = 0;
        for (let i = 1; i < claves.length; i += 1) {
          if (BigInt(claves[i] as string) > BigInt(claves[mayor] as string)) mayor = i;
        }
        const [clave] = claves.splice(mayor, 1);
        esperada.push(...(grupos.get(clave as string) ?? []).map((v) => v.id));
      }
      esperada.push(...(grupos.get("sin") ?? []).map((v) => v.id));
      expect(ordenar(lista), `largo ${largo}`).toEqual(esperada);
    }
  });
  it("no muta lo que recibe y es idempotente", () => {
    const entrada: V[] = [
      { id: "a", precios: ["1"] },
      { id: "b", precios: ["2"] },
    ];
    const copia = JSON.stringify(entrada);
    const una = ordenarPorMayorPrecio(entrada, (v) => v.precios);
    expect(JSON.stringify(entrada)).toBe(copia);
    expect(ordenarPorMayorPrecio(una, (v) => v.precios)).toEqual(una);
  });
  it("una lista vacía o de uno queda igual", () => {
    expect(ordenar([])).toEqual([]);
    expect(ordenar([{ id: "solo", precios: [] }])).toEqual(["solo"]);
  });
});

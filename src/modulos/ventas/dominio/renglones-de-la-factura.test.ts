import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { calcularTicket } from "./calcular-ticket";
import { renglonesDeLaFactura, type RenglonLeidoParaFacturar } from "./renglones-de-la-factura";

/**
 * Los renglones de la factura de una estadía (PF-3, Q-PF-4): cantidad = noches × precio por noche, una línea por cada precio distinto. Cada prueba
 * nombra la regla que cuida; las «violaciones inyectadas» comprueban que la prueba falla si se debilita la regla (una mutación a mano).
 */

const MAXIMO = 80;
const periodo = (desde: string, hasta: string) => ({
  desde: desde as FechaCivil,
  hasta: hasta as FechaCivil,
});

/** Una noche de alojamiento: una línea de cantidad 1 con su período. */
const noche = (
  cambios: Partial<RenglonLeidoParaFacturar> = {},
  dia = "2026-12-10",
): RenglonLeidoParaFacturar => ({
  descripcion: "Alojamiento",
  varianteNombre: null,
  opciones: [],
  unidadDeVenta: "NOCHE",
  unidadSimbolo: "noche",
  cantidad: "1.0000",
  precioUnitario: "100.000000",
  alicuota: "21",
  codigo: null,
  periodo: periodo(dia, dia),
  esServicio: false,
  ...cambios,
});

/** Una línea de un ticket de siempre (sin período): un producto. */
const producto = (cambios: Partial<RenglonLeidoParaFacturar> = {}): RenglonLeidoParaFacturar => ({
  descripcion: "Pan de campo",
  varianteNombre: null,
  opciones: [],
  unidadDeVenta: "UNIDAD",
  unidadSimbolo: "u",
  cantidad: "1.0000",
  precioUnitario: "400.000000",
  alicuota: "21",
  codigo: null,
  periodo: null,
  esServicio: false,
  ...cambios,
});

describe("renglonesDeLaFactura: una estadía sale con una línea por cada precio", () => {
  it("tres noches al mismo precio son UN renglón: cantidad 3 × el precio por noche", () => {
    const r = renglonesDeLaFactura([noche(), noche(), noche()], MAXIMO);
    expect(r).toEqual([
      {
        descripcion: "Alojamiento",
        cantidad: "3.0000",
        unidad: "noche",
        precioUnitario: "100.000000",
        alicuota: "21",
        codigo: null,
      },
    ]);
  });

  it("el código del producto viaja al renglón (0203), sin tocar la descripción ni lo que se imprime", () => {
    const r = renglonesDeLaFactura([producto({ codigo: "PAN-01" }), producto()], MAXIMO);
    expect(r.map((x) => x.codigo)).toEqual(["PAN-01", null]);
    expect(r.map((x) => x.descripcion)).toEqual(["Pan de campo", "Pan de campo"]);
  });

  it("dos noches iguales con códigos distintos no se juntan: cada renglón conserva el código de su producto", () => {
    const r = renglonesDeLaFactura([noche({ codigo: "A-1" }), noche({ codigo: "B-2" })], MAXIMO);
    expect(r.map((x) => [x.codigo, x.cantidad])).toEqual([
      ["A-1", "1.0000"],
      ["B-2", "1.0000"],
    ]);
    const juntas = renglonesDeLaFactura(
      [noche({ codigo: "A-1" }), noche({ codigo: "A-1" })],
      MAXIMO,
    );
    expect(juntas.map((x) => [x.codigo, x.cantidad])).toEqual([["A-1", "2.0000"]]);
  });

  it("un cambio de tarifa a mitad de la estadía da un renglón por precio, cada uno con su cantidad y su unitario", () => {
    const r = renglonesDeLaFactura(
      [
        noche({ precioUnitario: "100.000000" }),
        noche({ precioUnitario: "100.000000" }),
        noche({ precioUnitario: "120.000000" }),
      ],
      MAXIMO,
    );
    expect(r.map((x) => [x.cantidad, x.precioUnitario])).toEqual([
      ["2.0000", "100.000000"],
      ["1.0000", "120.000000"],
    ]);
  });

  it("noches no contiguas con el mismo precio van juntas (A, B, A = 2 × A y 1 × B), en el orden de la primera aparición (Q-PF-15)", () => {
    const r = renglonesDeLaFactura(
      [
        noche({ precioUnitario: "100.000000" }),
        noche({ precioUnitario: "150.000000" }),
        noche({ precioUnitario: "100.000000" }),
      ],
      MAXIMO,
    );
    expect(r.map((x) => [x.cantidad, x.precioUnitario])).toEqual([
      ["2.0000", "100.000000"],
      ["1.0000", "150.000000"],
    ]);
  });

  it("el mismo precio escrito de otra forma (100 y 100.000000) es el mismo precio", () => {
    const r = renglonesDeLaFactura(
      [noche({ precioUnitario: "100" }), noche({ precioUnitario: "100.000000" })],
      MAXIMO,
    );
    expect(r).toHaveLength(1);
    expect(r[0]?.cantidad).toBe("2.0000");
  });

  it("suma cantidades con decimales sin perder nada (1,5 + 0,25 = 1,75)", () => {
    const r = renglonesDeLaFactura(
      [noche({ cantidad: "1.5000" }), noche({ cantidad: "0.2500" })],
      MAXIMO,
    );
    expect(r[0]?.cantidad).toBe("1.7500");
  });

  it("no junta lo que se imprime distinto: otra descripción, otra unidad, otra alícuota o otro precio quedan en renglones propios", () => {
    const base = noche();
    const r = renglonesDeLaFactura(
      [
        base,
        noche({ descripcion: "Alojamiento Hab. 13" }),
        noche({ unidadDeVenta: "UNIDAD", unidadSimbolo: "u" }),
        noche({ alicuota: "10.5" }),
        noche({ precioUnitario: "100.000001" }),
      ],
      MAXIMO,
    );
    expect(r).toHaveLength(5);
    expect(r.every((x) => x.cantidad === "1.0000")).toBe(true);
  });

  it("la promoción pasa como la armó quien la creó: un renglón de cantidad 1, y dos promociones distintas nunca se juntan", () => {
    const promo = (habitacion: string) =>
      noche({
        descripcion: `Alojamiento Hab. ${habitacion} · Promo 3x1 · 3 noches (10/12 al 13/12)`,
        unidadDeVenta: "UNIDAD",
        unidadSimbolo: "u",
        precioUnitario: "200.000000",
        periodo: periodo("2026-12-10", "2026-12-13"),
      });
    const r = renglonesDeLaFactura([promo("12"), promo("13")], MAXIMO);
    expect(r).toHaveLength(2);
    expect(r.map((x) => x.cantidad)).toEqual(["1.0000", "1.0000"]);
    expect(r[0]?.unidad).toBeNull();
  });

  it("falla cerrado: si la suma se sale del rango, las líneas quedan separadas y no se pierde ninguna", () => {
    const r = renglonesDeLaFactura(
      [
        noche({ cantidad: "99999999999999.9999" }),
        noche({ cantidad: "1.0000" }),
        noche({ cantidad: "2.0000" }),
      ],
      MAXIMO,
    );
    // La segunda no entra en la primera (se saldría del rango) y arranca un grupo nuevo, al que sí se suma la tercera.
    expect(r.map((x) => x.cantidad)).toEqual(["99999999999999.9999", "3.0000"]);
  });

  it("la descripción se recorta antes de comparar, igual que la que recibe fiscal", () => {
    const larga = "x".repeat(100);
    const r = renglonesDeLaFactura(
      [noche({ descripcion: `${larga}A` }), noche({ descripcion: `${larga}B` })],
      20,
    );
    // Las dos quedan iguales después de recortarse a 19 + «…»: son la misma línea para la factura.
    expect(r).toHaveLength(1);
    expect(r[0]?.descripcion).toBe(`${"x".repeat(19)}…`);
    expect(r[0]?.cantidad).toBe("2.0000");
  });

  it("un precio que no se puede leer no se pierde ni se oculta: queda como llegó (fiscal lo rechazará) y no se junta con otro", () => {
    const r = renglonesDeLaFactura(
      [noche({ precioUnitario: "abc" }), noche({ precioUnitario: "abc" }), noche()],
      MAXIMO,
    );
    expect(r.map((x) => x.precioUnitario)).toEqual(["abc", "100.000000"]);
    expect(r[0]?.cantidad).toBe("2.0000");
  });

  it("una cantidad que no se puede leer no se junta con nada, ni como primera ni como segunda, y no se pierde", () => {
    const primeraMala = renglonesDeLaFactura([noche({ cantidad: "abc" }), noche()], MAXIMO);
    expect(primeraMala.map((x) => x.cantidad)).toEqual(["abc", "1.0000"]);
    const segundaMala = renglonesDeLaFactura([noche(), noche({ cantidad: "abc" })], MAXIMO);
    expect(segundaMala.map((x) => x.cantidad)).toEqual(["1.0000", "abc"]);
  });

  it("un fallo que no es de un valor ilegible (un defecto) no se traga: se propaga", () => {
    const sinTexto = noche({ precioUnitario: undefined as unknown as string });
    expect(() => renglonesDeLaFactura([sinTexto], MAXIMO)).toThrow();
  });

  it("es determinista y no toca lo que recibe", () => {
    const entrada = [noche(), noche({ precioUnitario: "130.000000" }), noche()];
    const copia = JSON.stringify(entrada);
    expect(renglonesDeLaFactura(entrada, MAXIMO)).toEqual(renglonesDeLaFactura(entrada, MAXIMO));
    expect(JSON.stringify(entrada)).toBe(copia);
  });

  it("sin renglones no hay renglones", () => {
    expect(renglonesDeLaFactura([], MAXIMO)).toEqual([]);
  });
});

describe("renglonesDeLaFactura: una noche sin cargo no sale en la factura (PF-4, Q-PF-6)", () => {
  it("el renglón de precio cero de una estadía se omite y las noches pagas quedan agrupadas", () => {
    const r = renglonesDeLaFactura(
      [noche(), noche({ precioUnitario: "0.000000" }), noche()],
      MAXIMO,
    );
    expect(r.map((x) => [x.cantidad, x.precioUnitario])).toEqual([["2.0000", "100.000000"]]);
  });

  it("cero escrito de cualquier forma es cero; un precio mínimo NO es cero y se manda (no cambia el total exacto)", () => {
    const r = renglonesDeLaFactura(
      [
        noche({ precioUnitario: "0" }),
        noche({ precioUnitario: "0.00" }),
        noche({ precioUnitario: "0.000001" }),
      ],
      MAXIMO,
    );
    expect(r.map((x) => x.precioUnitario)).toEqual(["0.000001"]);
  });

  it("un precio ilegible no se omite (no se oculta lo que no se puede leer)", () => {
    const r = renglonesDeLaFactura([noche({ precioUnitario: "abc" })], MAXIMO);
    expect(r.map((x) => x.precioUnitario)).toEqual(["abc"]);
  });

  it("un defecto al leer el precio no se traga: se propaga", () => {
    const sinTexto = noche({ precioUnitario: undefined as unknown as string });
    expect(() => renglonesDeLaFactura([sinTexto], MAXIMO)).toThrow();
  });

  it("solo estadías: la línea de precio cero de un ticket sin período se manda como siempre", () => {
    const r = renglonesDeLaFactura(
      [producto(), producto({ descripcion: "Postre de la casa", precioUnitario: "0.000000" })],
      MAXIMO,
    );
    expect(r.map((x) => x.descripcion)).toEqual(["Pan de campo", "Postre de la casa"]);
  });

  it("si todas las noches son sin cargo no queda ningún renglón (ese ticket es una cortesía total y no se factura)", () => {
    expect(
      renglonesDeLaFactura(
        [noche({ precioUnitario: "0.000000" }), noche({ precioUnitario: "0.000000" })],
        MAXIMO,
      ),
    ).toEqual([]);
  });

  it("una promoción nunca genera renglón en cero: su renglón de cantidad 1 con el total del paquete sale", () => {
    const r = renglonesDeLaFactura(
      [
        noche({
          descripcion: "Alojamiento Hab. 12 · Promo 3x1 · 3 noches (10/12 al 13/12)",
          precioUnitario: "200.000000",
          periodo: periodo("2026-12-10", "2026-12-13"),
        }),
      ],
      MAXIMO,
    );
    expect(r).toHaveLength(1);
  });
});

describe("renglonesDeLaFactura: un ticket sin período sale renglón por renglón, como siempre", () => {
  it("dos líneas iguales de pan NO se juntan y conservan sus textos tal como llegaron", () => {
    const entrada = [producto({ cantidad: "2.0000" }), producto({ cantidad: "2.0000" })];
    const r = renglonesDeLaFactura(entrada, MAXIMO);
    expect(r).toEqual([
      {
        descripcion: "Pan de campo",
        cantidad: "2.0000",
        unidad: null,
        precioUnitario: "400.000000",
        alicuota: "21",
        codigo: null,
      },
      {
        descripcion: "Pan de campo",
        cantidad: "2.0000",
        unidad: null,
        precioUnitario: "400.000000",
        alicuota: "21",
        codigo: null,
      },
    ]);
  });

  it("la unidad base («UNIDAD») no se imprime y una de peso sí", () => {
    const r = renglonesDeLaFactura(
      [
        producto({ unidadDeVenta: "UNIDAD", unidadSimbolo: "u" }),
        producto({ unidadDeVenta: "KILO", unidadSimbolo: "kg", cantidad: "1.2500" }),
      ],
      MAXIMO,
    );
    expect(r.map((x) => x.unidad)).toEqual([null, "kg"]);
  });

  it("un renglón de estadía y otro sin período no se mezclan (el ticket mixto lo rechaza antes; acá no se juntan nunca)", () => {
    const r = renglonesDeLaFactura(
      [
        noche(),
        producto({
          descripcion: "Alojamiento",
          unidadDeVenta: "NOCHE",
          unidadSimbolo: "noche",
          precioUnitario: "100.000000",
        }),
      ],
      MAXIMO,
    );
    expect(r).toHaveLength(2);
  });
});

describe("renglonesDeLaFactura: el total no cambia (propiedad)", () => {
  /** Una estadía de hasta 12 noches con precios de un conjunto chico, para que haya repetidos. */
  const noches = fc.array(
    fc.record({
      precio: fc.constantFrom("100.000000", "120.500000", "99.999999", "0.000000", "150.000000"),
      cantidad: fc.constantFrom("1.0000", "1.0000", "1.0000", "0.5000", "2.0000"),
    }),
    { minLength: 1, maxLength: 12 },
  );
  const totalDe = (lineas: readonly { precioUnitario: string; cantidad: string }[]): string =>
    importeATexto(
      calcularTicket(
        lineas.map((l, i) => ({
          id: `l${i}`,
          precioUnitario: precioUnitarioDesdeTexto(l.precioUnitario),
          cantidad: cantidadDesdeTexto(l.cantidad),
        })),
      ).total,
    );

  it("agrupar por precio da el mismo total que las noches sueltas, y nunca más renglones", () => {
    fc.assert(
      fc.property(noches, (datos) => {
        const entrada = datos.map((d) => noche({ precioUnitario: d.precio, cantidad: d.cantidad }));
        const salida = renglonesDeLaFactura(entrada, MAXIMO);
        expect(totalDe(salida)).toBe(
          totalDe(datos.map((d) => ({ precioUnitario: d.precio, cantidad: d.cantidad }))),
        );
        expect(salida.length).toBeLessThanOrEqual(entrada.length);
        // Un renglón por cada precio distinto: ni uno más, ni uno menos. El precio cero no sale (noche sin cargo) y aporta cero al total.
        const preciosPagos = new Set(datos.map((d) => d.precio).filter((p) => p !== "0.000000"));
        expect(salida.length).toBe(preciosPagos.size);
        expect(salida.some((x) => x.precioUnitario === "0.000000")).toBe(false);
      }),
    );
  });

  it("la suma de las cantidades se conserva por precio", () => {
    fc.assert(
      fc.property(noches, (datos) => {
        const salida = renglonesDeLaFactura(
          datos.map((d) => noche({ precioUnitario: d.precio, cantidad: d.cantidad })),
          MAXIMO,
        );
        const unidades = (texto: string): bigint => BigInt(texto.replace(".", ""));
        for (const s of salida) {
          const esperado = datos
            .filter((d) => d.precio === s.precioUnitario)
            .reduce((a, d) => a + unidades(d.cantidad), 0n);
          expect(unidades(s.cantidad)).toBe(esperado);
        }
      }),
    );
  });
});

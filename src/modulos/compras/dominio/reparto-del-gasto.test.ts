import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import {
  importeATexto,
  importeDesdeTexto,
  sumar,
  importeCero,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  REGLA_ANTERIOR,
  REGLA_VIGENTE,
  reglaDeRepartoDesde,
  repartoDelGasto,
  type ConceptoDelGasto,
} from "./reparto-del-gasto";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const importe = (texto: string) => importeDesdeTexto(ARS, texto);
const textos = (r: ReturnType<typeof repartoDelGasto>, concepto: string) =>
  r.ok ? r.valor.map((p) => importeATexto(p.conceptos[concepto] ?? importeCero(ARS))) : [];

describe("el reparto de un gasto entre sucursales", () => {
  it("60/40: neto $ 10.000, IVA $ 2.100 y cargo $ 12.100 → $ 7.260 y $ 4.840 (ejemplo del diseño)", () => {
    const r = repartoDelGasto(
      [
        { concepto: "neto:21", importe: importe("10000.00") },
        { concepto: "iva:21", importe: importe("2100.00") },
      ],
      [
        { sucursalId: B, porcentaje: "40" },
        { sucursalId: A, porcentaje: "60" },
      ],
    );
    expect(textos(r, "neto:21")).toEqual(["6000.00", "4000.00"]);
    expect(textos(r, "iva:21")).toEqual(["1260.00", "840.00"]);
    expect(
      r.ok && r.valor.map((p) => [p.sucursalId, p.porcentaje, importeATexto(p.total)]),
    ).toEqual([
      [A, "60.00", "7260.00"],
      [B, "40.00", "4840.00"],
    ]);
  });

  it("neto $ 100,01 en 33,33 / 33,33 / 33,34 % → 33,34 / 33,33 / 33,34 (el sobrante, al primero: regla del libro, 21/11/2026); el IVA $ 21,00 en los mismos porcentajes → 7,01 / 6,99 / 7,00", () => {
    const r = repartoDelGasto(
      [
        { concepto: "neto:21", importe: importe("100.01") },
        { concepto: "iva:21", importe: importe("21.00") },
      ],
      [
        { sucursalId: C, porcentaje: "33.34" },
        { sucursalId: A, porcentaje: "33.33" },
        { sucursalId: B, porcentaje: "33.33" },
      ],
    );
    expect(textos(r, "neto:21")).toEqual(["33.34", "33.33", "33.34"]);
    expect(textos(r, "iva:21")).toEqual(["7.01", "6.99", "7.00"]);
  });

  it("los porcentajes se normalizan a dos decimales: «33.3», «66.70», «100», «100.0» y «100.00» valen lo que dicen", () => {
    const r = repartoDelGasto(
      [{ concepto: "x", importe: importe("10.00") }],
      [
        { sucursalId: A, porcentaje: "33.3" },
        { sucursalId: B, porcentaje: "66.70" },
      ],
    );
    expect(r.ok && r.valor.map((p) => p.porcentaje)).toEqual(["33.30", "66.70"]);
    for (const cien of ["100", "100.0", "100.00"]) {
      const sola = repartoDelGasto([], [{ sucursalId: A, porcentaje: cien }]);
      expect(sola.ok && sola.valor.map((p) => p.porcentaje)).toEqual(["100.00"]);
    }
    const unCentesimo = repartoDelGasto(
      [{ concepto: "x", importe: importe("100.00") }],
      [
        { sucursalId: A, porcentaje: "0.01" },
        { sucursalId: B, porcentaje: "99.99" },
      ],
    );
    expect(textos(unCentesimo, "x")).toEqual(["0.01", "99.99"]);
  });

  it("el orden es fijo: por id ascendente y «sin sucursal» al final, venga como venga", () => {
    const r = repartoDelGasto(
      [{ concepto: "neto:21", importe: importe("100.00") }],
      [
        { sucursalId: null, porcentaje: "20" },
        { sucursalId: B, porcentaje: "30" },
        { sucursalId: A, porcentaje: "50" },
      ],
    );
    expect(r.ok && r.valor.map((p) => p.sucursalId)).toEqual([A, B, null]);
  });

  it("una sola sucursal al 100 % se lleva todo; «sin sucursal» sola también", () => {
    const todo = repartoDelGasto(
      [{ concepto: "x", importe: importe("12.34") }],
      [{ sucursalId: null, porcentaje: "100" }],
    );
    expect(textos(todo, "x")).toEqual(["12.34"]);
  });

  it("rechaza lo que no suma exacto 100,00, un porcentaje de más de dos decimales o cero, una sucursal repetida y una imputación vacía", () => {
    const uno = [{ concepto: "x", importe: importe("10.00") }];
    const malos: readonly (readonly { sucursalId: string | null; porcentaje: string }[])[] = [
      [],
      [{ sucursalId: A, porcentaje: "99" }],
      [{ sucursalId: A, porcentaje: "100.01" }],
      [
        { sucursalId: A, porcentaje: "50.005" },
        { sucursalId: B, porcentaje: "49.995" },
      ],
      [
        { sucursalId: A, porcentaje: "0" },
        { sucursalId: B, porcentaje: "100" },
      ],
      [
        { sucursalId: A, porcentaje: "-10" },
        { sucursalId: B, porcentaje: "110" },
      ],
      [{ sucursalId: A, porcentaje: "abc" }],
      [
        { sucursalId: A, porcentaje: "50" },
        { sucursalId: A, porcentaje: "50" },
      ],
      [
        { sucursalId: null, porcentaje: "50" },
        { sucursalId: null, porcentaje: "50" },
      ],
      [
        { sucursalId: A, porcentaje: "5e1" },
        { sucursalId: B, porcentaje: "50" },
      ],
    ];
    for (const malo of malos) {
      expect(repartoDelGasto(uno, malo), JSON.stringify(malo)).toEqual({
        ok: false,
        error: "IMPUTACION_INVALIDA",
      });
    }
  });

  it("rechaza conceptos repetidos y con importe negativo", () => {
    const cien = [{ sucursalId: A, porcentaje: "100" }];
    expect(
      repartoDelGasto(
        [
          { concepto: "x", importe: importe("1.00") },
          { concepto: "x", importe: importe("2.00") },
        ],
        cien,
      ),
    ).toEqual({ ok: false, error: "CONCEPTOS_INVALIDOS" });
    expect(
      repartoDelGasto([{ concepto: "x", importe: { ...importe("1.00"), unidades: -1n } }], cien),
    ).toEqual({ ok: false, error: "CONCEPTOS_INVALIDOS" });
  });

  it("sin conceptos el reparto es de ceros", () => {
    const r = repartoDelGasto(
      [],
      [
        { sucursalId: A, porcentaje: "70" },
        { sucursalId: B, porcentaje: "30" },
      ],
    );
    expect(r.ok && r.valor.map((p) => importeATexto(p.total))).toEqual(["0.00", "0.00"]);
  });
});

describe("propiedades del reparto de un gasto", () => {
  /** Porcentajes de dos decimales que suman exacto 10.000 centésimas, cada uno positivo, de una a ocho sucursales (la última, a veces «sin sucursal»). */
  const imputaciones = fc
    .integer({ min: 1, max: 8 })
    .chain((n) =>
      fc.array(fc.integer({ min: 1, max: 10_000 }), { minLength: n, maxLength: n }).map((pesos) => {
        const suma = pesos.reduce((a, b) => a + b, 0);
        // Se escalan a 10.000 y el resto va al primero, siempre positivo.
        const escalados = pesos.map((p) => Math.max(1, Math.floor((p * 10_000) / suma)));
        const falta = 10_000 - escalados.reduce((a, b) => a + b, 0);
        escalados[0] = (escalados[0] ?? 1) + falta;
        return escalados;
      }),
    )
    .filter(
      (escalados) =>
        escalados.every((e) => e > 0) && escalados.reduce((a, b) => a + b, 0) === 10_000,
    )
    .chain((escalados) =>
      fc.boolean().map((ultimaSinSucursal) =>
        escalados.map((e, i) => ({
          sucursalId:
            ultimaSinSucursal && i === escalados.length - 1
              ? null
              : `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
          porcentaje: `${Math.floor(e / 100)}.${String(e % 100).padStart(2, "0")}`,
        })),
      ),
    );
  const montos = fc.array(fc.bigInt({ min: 0n, max: 10n ** 13n }), { minLength: 1, maxLength: 6 });

  it("Σ por concepto = el comprobante al centavo, el total de cada sucursal es la suma de sus conceptos y todo reparto es ≥ 0", () => {
    fc.assert(
      fc.property(imputaciones, montos, (imputacion, unidades) => {
        const conceptos: ConceptoDelGasto[] = unidades.map((u, i) => ({
          concepto: `c${i}`,
          importe: { ...importeCero(ARS), unidades: u },
        }));
        const r = repartoDelGasto(conceptos, imputacion);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        for (const { concepto, importe: original } of conceptos) {
          const suma = r.valor.reduce(
            (acumulado, p) => sumar(acumulado, p.conceptos[concepto] ?? importeCero(ARS)),
            importeCero(ARS),
          );
          expect(suma.unidades).toBe(original.unidades);
        }
        for (const parte of r.valor) {
          const deLosConceptos = Object.values(parte.conceptos).reduce(
            (a, c) => sumar(a, c),
            importeCero(ARS),
          );
          expect(parte.total.unidades).toBe(deLosConceptos.unidades);
          expect(Object.values(parte.conceptos).every((c) => c.unidades >= 0n)).toBe(true);
        }
        const sumaTotal = r.valor.reduce((a, p) => sumar(a, p.total), importeCero(ARS));
        expect(sumaTotal.unidades).toBe(unidades.reduce((a, b) => a + b, 0n));
      }),
    );
  });

  it("el orden de la imputación pedida no cambia el resultado", () => {
    fc.assert(
      fc.property(imputaciones, montos, (imputacion, unidades) => {
        const conceptos: ConceptoDelGasto[] = unidades.map((u, i) => ({
          concepto: `c${i}`,
          importe: { ...importeCero(ARS), unidades: u },
        }));
        const derecho = repartoDelGasto(conceptos, imputacion);
        const revertido = repartoDelGasto(conceptos, [...imputacion].reverse());
        expect(revertido).toEqual(derecho);
      }),
    );
  });
});

describe("la regla de centavos del gasto (DEC-COM-218)", () => {
  const cuartos = [
    { sucursalId: A, porcentaje: "25" },
    { sucursalId: B, porcentaje: "75" },
  ];
  const dos = [{ concepto: "neto:21", importe: importe("0.02") }];

  it("con restos iguales, el centavo va al de mayor importe; la anterior lo deja en el primero", () => {
    expect(textos(repartoDelGasto(dos, cuartos, REGLA_VIGENTE), "neto:21")).toEqual([
      "0.00",
      "0.02",
    ]);
    expect(textos(repartoDelGasto(dos, cuartos, REGLA_ANTERIOR), "neto:21")).toEqual([
      "0.01",
      "0.01",
    ]);
  });

  it("sin indicar la regla reparte como la anterior (solo para validar y normalizar)", () => {
    expect(textos(repartoDelGasto(dos, cuartos), "neto:21")).toEqual(["0.01", "0.01"]);
  });

  it("solo se conocen la 1 y la 2: otra cosa no se reparte", () => {
    expect(reglaDeRepartoDesde(1)).toBe(REGLA_ANTERIOR);
    expect(reglaDeRepartoDesde(2)).toBe(REGLA_VIGENTE);
    for (const otro of [0, 3, "2", null, undefined]) {
      expect(() => reglaDeRepartoDesde(otro)).toThrow("regla de reparto desconocida");
    }
  });
});

import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION } from "./devolucion";
import { aplicarCambiosDeMedio, cobradoPorPar, decidirRestoPorPar } from "./resto-por-par";

const imp = (monto: string) => importeDesdeTexto(ARS, monto);
const par = (medio: string, monto: string, cuenta: string | null = null) => ({
  medioDePagoId: medio,
  cuentaDeCobroId: cuenta,
  importe: imp(monto),
});
const textos = (r: ReturnType<typeof decidirRestoPorPar>) =>
  r.ok
    ? {
        total: importeATexto(r.valor.total),
        lineas: r.valor.lineas.map((l) => [
          l.medioDePagoId,
          l.cuentaDeCobroId,
          importeATexto(l.importe),
        ]),
      }
    : r;

describe("cobradoPorPar", () => {
  it("suma por par y toma el medio VIGENTE: la última corrección manda", () => {
    const r = cobradoPorPar([
      { medioDePagoId: "efec", cuentaDeCobroId: null, importe: imp("100.00"), correcciones: [] },
      { medioDePagoId: "efec", cuentaDeCobroId: null, importe: imp("50.50"), correcciones: [] },
      {
        medioDePagoId: "efec",
        cuentaDeCobroId: null,
        importe: imp("30.00"),
        correcciones: [
          { medioDespuesId: "tarj", cuentaDespuesId: "c1" },
          { medioDespuesId: "transf", cuentaDespuesId: "c2" },
        ],
      },
    ]);
    expect(r.map((p) => [p.medioDePagoId, p.cuentaDeCobroId, importeATexto(p.importe)])).toEqual([
      ["efec", null, "150.50"],
      ["transf", "c2", "30.00"],
    ]);
  });
});

describe("decidirRestoPorPar", () => {
  const cobrado = [par("efec", "6000.00"), par("tarj", "4000.00", "c1")];

  it("sin devoluciones previas: una línea por par con lo cobrado, suma exacta a lo devolvible", () => {
    const r = decidirRestoPorPar({ cobrado, devuelto: [], devolvible: imp("10000.00") });
    expect(textos(r)).toEqual({
      total: "10000.00",
      lineas: [
        ["efec", null, "6000.00"],
        ["tarj", "c1", "4000.00"],
      ],
    });
  });

  it("devolución previa de $ 2.500 por EFECTIVO: devuelve efectivo $ 3.500 y tarjeta $ 4.000", () => {
    const r = decidirRestoPorPar({
      cobrado,
      devuelto: [par("efec", "2500.00")],
      devolvible: imp("7500.00"),
    });
    expect(textos(r)).toEqual({
      total: "7500.00",
      lineas: [
        ["efec", null, "3500.00"],
        ["tarj", "c1", "4000.00"],
      ],
    });
  });

  it("(a) devolución previa por un medio con el que SÍ se cobró (tarjeta $ 2.500): NO bloquea; efectivo $ 6.000 y tarjeta $ 1.500", () => {
    const r = decidirRestoPorPar({
      cobrado,
      devuelto: [par("tarj", "2500.00", "c1")],
      devolvible: imp("7500.00"),
    });
    expect(textos(r)).toEqual({
      total: "7500.00",
      lineas: [
        ["efec", null, "6000.00"],
        ["tarj", "c1", "1500.00"],
      ],
    });
  });

  it("(b) devolución previa por un medio o una cuenta con la que NO se cobró: DEVOLUCION_PREVIA_POR_OTRO_MEDIO", () => {
    for (const previa of [par("transf", "100.00", "c9"), par("tarj", "100.00", "otra-cuenta")]) {
      expect(
        decidirRestoPorPar({ cobrado, devuelto: [previa], devolvible: imp("9900.00") }),
      ).toEqual({ ok: false, error: "DEVOLUCION_PREVIA_POR_OTRO_MEDIO" });
    }
  });

  it("(c) resto negativo por un par (devuelto $ 4.500 por una tarjeta cobrada por $ 4.000): DEVOLUCION_PREVIA_POR_OTRO_MEDIO", () => {
    expect(
      decidirRestoPorPar({
        cobrado,
        devuelto: [par("tarj", "4500.00", "c1")],
        devolvible: imp("5500.00"),
      }),
    ).toEqual({ ok: false, error: "DEVOLUCION_PREVIA_POR_OTRO_MEDIO" });
  });

  it("ya devuelto todo: cero líneas y total cero (se anula sin mover caja)", () => {
    const r = decidirRestoPorPar({
      cobrado,
      devuelto: [par("efec", "6000.00"), par("tarj", "4000.00", "c1")],
      devolvible: imp("0.00"),
    });
    expect(textos(r)).toEqual({ total: "0.00", lineas: [] });
  });

  it("nada por devolver aunque lo devuelto salió por un medio con que NO se cobró: se anula sin mover caja (no es el caso ambiguo)", () => {
    const r = decidirRestoPorPar({
      cobrado: [par("efec", "6000.00")],
      devuelto: [par("transf", "6000.00", "c9")],
      devolvible: imp("0.00"),
    });
    expect(textos(r)).toEqual({ total: "0.00", lineas: [] });
  });

  it("un par devuelto por completo no genera línea y los demás siguen por su resto", () => {
    const r = decidirRestoPorPar({
      cobrado,
      devuelto: [par("efec", "6000.00")],
      devolvible: imp("4000.00"),
    });
    expect(textos(r)).toEqual({ total: "4000.00", lineas: [["tarj", "c1", "4000.00"]] });
  });

  it("varias devoluciones previas del mismo par se suman", () => {
    const r = decidirRestoPorPar({
      cobrado,
      devuelto: [par("efec", "1000.00"), par("efec", "500.01")],
      devolvible: imp("8499.99"),
    });
    expect(textos(r)).toEqual({
      total: "8499.99",
      lineas: [
        ["efec", null, "4499.99"],
        ["tarj", "c1", "4000.00"],
      ],
    });
  });

  it("si la suma de los restos no es lo que la base dice que queda: RESTO_INCONSISTENTE (no se anula nada)", () => {
    expect(decidirRestoPorPar({ cobrado, devuelto: [], devolvible: imp("9999.99") })).toEqual({
      ok: false,
      error: "RESTO_INCONSISTENTE",
    });
    expect(decidirRestoPorPar({ cobrado, devuelto: [], devolvible: imp("10000.01") })).toEqual({
      ok: false,
      error: "RESTO_INCONSISTENTE",
    });
  });

  it("más pares con resto que líneas admite una devolución: LINEAS_INVALIDAS", () => {
    const n = MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION + 1;
    const muchos = Array.from({ length: n }, (_, i) =>
      par(`m${String(i).padStart(2, "0")}`, "1.00"),
    );
    expect(
      decidirRestoPorPar({ cobrado: muchos, devuelto: [], devolvible: imp(`${n}.00`) }),
    ).toEqual({ ok: false, error: "LINEAS_INVALIDAS" });
  });

  it("las líneas salen ordenadas por (medio, cuenta) sin depender del orden de lo cobrado", () => {
    const a = decidirRestoPorPar({
      cobrado: [par("b", "1.00"), par("a", "2.00"), par("a", "3.00", "z")],
      devuelto: [],
      devolvible: imp("6.00"),
    });
    const b = decidirRestoPorPar({
      cobrado: [par("a", "3.00", "z"), par("a", "2.00"), par("b", "1.00")],
      devuelto: [],
      devolvible: imp("6.00"),
    });
    expect(textos(a)).toEqual(textos(b));
    expect(textos(a)).toEqual({
      total: "6.00",
      lineas: [
        ["a", null, "2.00"],
        ["a", "z", "3.00"],
        ["b", null, "1.00"],
      ],
    });
  });

  it("los centavos no se redondean: $ 0,01 de resto sale tal cual", () => {
    const r = decidirRestoPorPar({
      cobrado: [par("efec", "100.00")],
      devuelto: [par("efec", "99.99")],
      devolvible: imp("0.01"),
    });
    expect(textos(r)).toEqual({ total: "0.01", lineas: [["efec", null, "0.01"]] });
  });
});

describe("aplicarCambiosDeMedio (DEC-VEN-120)", () => {
  const A = "0b0b0b0b-1111-4222-8333-4444444444a1";
  const B = "0b0b0b0b-1111-4222-8333-4444444444b2";
  const C = "0b0b0b0b-1111-4222-8333-4444444444c3";
  const CUENTA = "0b0b0b0b-1111-4222-8333-4444444444d4";
  const linea = (medio: string, monto: string, cuenta: string | null = null) => ({
    medioDePagoId: medio,
    cuentaDeCobroId: cuenta,
    importe: imp(monto),
  });
  const par = (medio: string, cuenta: string | null = null) => ({
    medioDePagoId: medio,
    cuentaDeCobroId: cuenta,
  });
  const lineas = [linea(A, "6000.01"), linea(B, "3999.99")];

  it("sin cambios devuelve las mismas líneas", () => {
    expect(aplicarCambiosDeMedio(lineas, [])).toEqual({ ok: true, valor: lineas });
  });
  it("cambia el par de una línea sin tocar el importe, y admite cuenta", () => {
    expect(aplicarCambiosDeMedio(lineas, [{ de: par(B), a: par(C, CUENTA) }])).toEqual({
      ok: true,
      valor: [linea(A, "6000.01"), linea(C, "3999.99", CUENTA)],
    });
  });
  it("dos líneas que terminan en el mismo par se suman al centavo", () => {
    expect(aplicarCambiosDeMedio(lineas, [{ de: par(B), a: par(A) }])).toEqual({
      ok: true,
      valor: [linea(A, "10000.00")],
    });
  });
  it.each([
    ["un origen sin resto", [{ de: par(C), a: par(A) }]],
    ["el mismo medio con otra cuenta como origen", [{ de: par(A, CUENTA), a: par(B) }]],
    [
      "un origen repetido",
      [
        { de: par(A), a: par(B) },
        { de: par(A), a: par(C) },
      ],
    ],
    ["un destino sin forma de id", [{ de: par(A), a: par("x") }]],
    ["una cuenta sin forma de id", [{ de: par(A), a: par(B, "x") }]],
  ])("rechaza %s", (_, cambios) => {
    expect(aplicarCambiosDeMedio(lineas, cambios)).toEqual({
      ok: false,
      error: "CAMBIO_DE_MEDIO_INVALIDO",
    });
  });
});

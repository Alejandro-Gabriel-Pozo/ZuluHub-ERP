import fc from "fast-check";
import { REGLA_ANTERIOR, REGLA_VIGENTE } from "./reparto-del-gasto";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import { calcularComprobante } from "./comprobante";
import {
  conceptosDelComprobante,
  huellaDelGasto,
  leerImputaciones,
  leerGasto,
  renglonesConSuNeto,
  periodoDelGasto,
  repartoDelCargoDelGasto,
} from "./gasto";
import { camposDeHuellaDeFactura, leerPercepciones, tributosDeLaPantalla } from "./factura";
import { huellaDeComando } from "./huella";
import { periodoDeLaFecha } from "./periodo";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const RUBRO = "00000000-0000-4000-8000-0000000000f1";

const pedido = (cambios: Record<string, unknown> = {}) => ({
  tipo: "FACTURA_A",
  puntoDeVenta: 1,
  numero: 123,
  fecha: "2026-10-15",
  vencimientoDePago: null,
  renglones: [{ rubroId: RUBRO, neto: "10000", alicuota: "21" }],
  percepciones: null,
  totalSegunFactura: "12100.00",
  cuitDelProveedor: "20123456786",
  imputaciones: [
    { sucursalId: A, porcentaje: "60" },
    { sucursalId: B, porcentaje: "40" },
  ],
  ...cambios,
});

const calcular = (
  neto: string,
  alicuota: string,
  total: string,
  percepciones: string | null = null,
) => {
  const r = calcularComprobante({
    tipo: "FACTURA_A",
    lineas: [{ cantidadFacturada: "1", precioNeto: neto, alicuota }],
    tributos:
      percepciones === null ? [] : [{ tipo: "PERCEPCION_SIN_CLASIFICAR", importe: percepciones }],
    totalSegunFactura: total,
    condicionDeLaEmpresa: "RESPONSABLE_INSCRIPTO",
  });
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

describe("leer un gasto (lista de permitidos)", () => {
  it("una factura de gasto completa: cada renglón es un rubro con cantidad 1 y su neto", () => {
    const r = leerGasto(pedido());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.rubros).toEqual([RUBRO]);
    expect(r.valor.factura.lineas).toEqual([
      { renglon: 1, cantidadFacturada: "1", precioNeto: "10000", alicuota: "21" },
    ]);
    expect(r.valor.periodo).toBeNull();
    expect(periodoDelGasto(r.valor)).toBe("2026-10-01");
  });

  it("rechaza lo que no es una factura de gasto válida", () => {
    const error = (cambios: Record<string, unknown>) => {
      const r = leerGasto(pedido(cambios));
      return r.ok ? "OK" : r.error;
    };
    expect(error({ renglones: [] })).toBe("LINEAS_REQUERIDAS");
    expect(error({ renglones: undefined })).toBe("LINEAS_REQUERIDAS");
    expect(error({ renglones: [{ rubroId: "no-es-un-uuid", neto: "1", alicuota: "21" }] })).toBe(
      "RUBRO_DE_GASTO_NO_ENCONTRADO",
    );
    expect(error({ renglones: [{ neto: "1", alicuota: "21" }] })).toBe(
      "RUBRO_DE_GASTO_NO_ENCONTRADO",
    );
    expect(error({ renglones: [{ rubroId: RUBRO, neto: 10, alicuota: "21" }] })).toBe(
      "RENGLONES_INVALIDOS",
    );
    expect(error({ tipo: "NOTA_CREDITO_A" })).toBe("TIPO_DE_COMPROBANTE_INVALIDO");
    expect(error({ moneda: "USD" })).toBe("MONEDA_NO_SOPORTADA");
    expect(error({ fecha: "2026-13-40" })).toBe("FECHA_INVALIDA");
    expect(error({ periodo: "2026-13" })).toBe("PERIODO_INVALIDO");
    expect(error({ periodo: 202610 })).toBe("PERIODO_INVALIDO");
    expect(error({ imputaciones: [] })).toBe("IMPUTACION_INVALIDA");
    expect(error({ imputaciones: undefined })).toBe("IMPUTACION_INVALIDA");
    // suma 99
    expect(
      error({
        imputaciones: [
          { sucursalId: A, porcentaje: "60" },
          { sucursalId: B, porcentaje: "39" },
        ],
      }),
    ).toBe("IMPUTACION_INVALIDA");
    // sucursal repetida
    expect(
      error({
        imputaciones: [
          { sucursalId: A, porcentaje: "50" },
          { sucursalId: A, porcentaje: "50" },
        ],
      }),
    ).toBe("IMPUTACION_INVALIDA");
    // sucursal que no es un identificador, porcentaje que no es texto, porcentaje con tres decimales
    expect(error({ imputaciones: [{ sucursalId: "x", porcentaje: "100" }] })).toBe(
      "IMPUTACION_INVALIDA",
    );
    expect(error({ imputaciones: [{ sucursalId: A, porcentaje: 100 }] })).toBe(
      "IMPUTACION_INVALIDA",
    );
    expect(error({ imputaciones: [{ sucursalId: A, porcentaje: "99.999" }] })).toBe(
      "IMPUTACION_INVALIDA",
    );
  });

  it("acepta «sin sucursal» (null o ausente) y un período AAAA-MM que pasa al primer día del mes", () => {
    const r = leerGasto(pedido({ periodo: "2026-09", imputaciones: [{ porcentaje: "100" }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.imputaciones).toEqual([{ sucursalId: null, porcentaje: "100" }]);
    expect(periodoDelGasto(r.valor)).toBe("2026-09-01");
    expect(periodoDeLaFecha("2026-02-28")).toBe("2026-02-01");
  });

  it("topa las filas de la imputación", () => {
    const muchas = Array.from({ length: 101 }, (_, i) => ({
      sucursalId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      porcentaje: "1",
    }));
    expect(leerGasto(pedido({ imputaciones: muchas })).ok).toBe(false);
  });
});

describe("la huella del gasto", () => {
  const leido = (cambios: Record<string, unknown> = {}) => {
    const r = leerGasto(pedido(cambios));
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };
  it("el mismo pedido da la misma huella aunque las sucursales vengan en otro orden; cualquier otro dato da otra", () => {
    const base = huellaDelGasto(C, leido());
    expect(
      huellaDelGasto(
        C,
        leido({
          imputaciones: [
            { sucursalId: B, porcentaje: "40" },
            { sucursalId: A, porcentaje: "60" },
          ],
        }),
      ),
    ).toBe(base);
    expect(huellaDelGasto(A, leido())).not.toBe(base);
    expect(huellaDelGasto(C, leido({ periodo: "2026-09" }))).not.toBe(base);
    expect(
      huellaDelGasto(C, leido({ renglones: [{ rubroId: B, neto: "10000", alicuota: "21" }] })),
    ).not.toBe(base);
    expect(
      huellaDelGasto(
        C,
        leido({
          imputaciones: [
            { sucursalId: A, porcentaje: "50" },
            { sucursalId: B, porcentaje: "50" },
          ],
        }),
      ),
    ).not.toBe(base);
    expect(
      huellaDelGasto(C, leido({ imputaciones: [{ sucursalId: null, porcentaje: "100" }] })),
    ).not.toBe(base);
  });
});

/** Los casos de la regla anterior (lo ya registrado, que no se recalcula). */
const cargoAnterior = (
  calculado: Parameters<typeof repartoDelCargoDelGasto>[0],
  imputaciones: Parameters<typeof repartoDelCargoDelGasto>[1],
) => repartoDelCargoDelGasto(calculado, imputaciones, REGLA_ANTERIOR);

describe("el reparto del cargo del gasto", () => {
  const total = (r: ReturnType<typeof repartoDelCargoDelGasto>) =>
    r.ok ? r.valor.map((p) => `${p.sucursalId ?? "-"}:${p.importe}`) : r.error;

  it("neto $ 10.000 + IVA 21 % = $ 12.100, 60/40: $ 7.260 y $ 4.840 (prueba del dueño)", () => {
    const r = cargoAnterior(calcular("10000", "21", "12100"), [
      { sucursalId: B, porcentaje: "40" },
      { sucursalId: A, porcentaje: "60" },
    ]);
    expect(total(r)).toEqual([`${A}:7260.00`, `${B}:4840.00`]);
  });

  it("neto 100,01 con 33,33 / 33,33 / 33,34 %: el sobrante va al primero del orden; el cargo suma el total", () => {
    const calculado = calcular("100.01", "21", "121.01");
    const r = cargoAnterior(calculado, [
      { sucursalId: A, porcentaje: "33.33" },
      { sucursalId: B, porcentaje: "33.33" },
      { sucursalId: C, porcentaje: "33.34" },
    ]);
    // neto 33,34/33,33/33,34 + IVA (21,00 → 7,01/6,99/7,00): 40,35 / 40,32 / 40,34 = 121,01
    expect(total(r)).toEqual([`${A}:40.35`, `${B}:40.32`, `${C}:40.34`]);
  });

  it("«sin sucursal» va al final del orden; la percepción y lo no gravado también se reparten", () => {
    const calculado = calcular("1000", "21", "1260", "50");
    const r = cargoAnterior(calculado, [
      { sucursalId: null, porcentaje: "50" },
      { sucursalId: A, porcentaje: "50" },
    ]);
    expect(total(r)).toEqual([`${A}:630.00`, "-:630.00"]);
  });

  it("la diferencia de un centavo entre el papel y el cálculo se suma a la primera sucursal", () => {
    const calculado = calcular("10000", "21", "12100.01");
    const r = cargoAnterior(calculado, [
      { sucursalId: A, porcentaje: "60" },
      { sucursalId: B, porcentaje: "40" },
    ]);
    expect(total(r)).toEqual([`${A}:7260.01`, `${B}:4840.00`]);
  });

  it("en lo ya registrado la diferencia sigue yendo a la primera aunque otra cargue más", () => {
    const r = cargoAnterior(calcular("10000", "21", "12100.01"), [
      { sucursalId: A, porcentaje: "40" },
      { sucursalId: B, porcentaje: "60" },
    ]);
    expect(total(r)).toEqual([`${A}:4840.01`, `${B}:7260.00`]);
  });

  it("una sucursal que queda en cero no lleva fila de cargo; si la diferencia deja a la primera en negativo, TOTAL_INVALIDO", () => {
    const chica = calcular("0.01", "NO_GRAVADO", "0.01");
    const r = cargoAnterior(chica, [
      { sucursalId: B, porcentaje: "50" },
      { sucursalId: A, porcentaje: "50" },
    ]);
    expect(total(r)).toEqual([`${A}:0.01`]);
    const negativo = cargoAnterior(calcular("1", "21", "0.00"), [
      { sucursalId: A, porcentaje: "10" },
      { sucursalId: B, porcentaje: "90" },
    ]);
    expect(total(negativo)).toBe("TOTAL_INVALIDO");
    // …y un total en cero que deja todo en cero no tiene cargo que repartir.
    const vacio = cargoAnterior(calcular("1", "21", "0.00"), [
      { sucursalId: A, porcentaje: "100" },
    ]);
    expect(total(vacio)).toBe("TOTAL_INVALIDO");
  });

  describe("la diferencia con el papel, por porcentaje (regla vigente, DEC-COM-218 y DEC-COM-287)", () => {
    const vigente = (neto: string, papel: string, a: string, b: string) =>
      total(
        repartoDelCargoDelGasto(
          calcular(neto, "NO_GRAVADO", papel),
          [
            { sucursalId: A, porcentaje: a },
            { sucursalId: B, porcentaje: b },
          ],
          REGLA_VIGENTE,
        ),
      );

    it("5.000 calculados y 9.000 en el papel, 60/40: 5.400 y 3.600 (ejemplo de Diseño)", () => {
      expect(vigente("5000", "9000.00", "60", "40")).toEqual([`${A}:5400.00`, `${B}:3600.00`]);
    });

    it("de menos también va por porcentaje: 12.000 calculados y 100 en el papel, 60/40: 60 y 40", () => {
      expect(vigente("12000", "100.00", "60", "40")).toEqual([`${A}:60.00`, `${B}:40.00`]);
    });

    it("los centavos: mayor resto; con restos iguales, el de mayor porcentaje y si siguen, el primero del orden", () => {
      // 0,01 entre 50/50: empatan en todo, va al primero.
      expect(vigente("100", "100.01", "50", "50")).toEqual([`${A}:50.01`, `${B}:50.00`]);
      // 0,02 entre 25/75: restos 0,5 y 1,5 centavos empatan en el medio centavo: el de mayor porcentaje.
      expect(vigente("100", "100.02", "25", "75")).toEqual([`${A}:25.00`, `${B}:75.02`]);
    });

    it("un total en cero en el papel no tiene cargo que repartir", () => {
      expect(vigente("100", "0.00", "60", "40")).toBe("TOTAL_INVALIDO");
    });

    it("propiedad: las partes suman exactamente el total del papel y ninguna es negativa", () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 99_999_999 }),
          fc.integer({ min: 1, max: 99_999_999 }),
          fc.integer({ min: 1, max: 9_999 }),
          (neto, papel, centesimas) => {
            const texto = (c: number) => (c / 100).toFixed(2);
            const r = repartoDelCargoDelGasto(
              calcular(texto(neto), "NO_GRAVADO", texto(papel)),
              [
                { sucursalId: A, porcentaje: texto(centesimas) },
                { sucursalId: B, porcentaje: texto(10_000 - centesimas) },
              ],
              REGLA_VIGENTE,
            );
            if (!r.ok) throw new Error(r.error);
            const suma = r.valor.reduce((a, p) => a + BigInt(p.importe.replace(".", "")), 0n);
            expect(suma).toBe(BigInt(papel));
            expect(r.valor.every((p) => !p.importe.startsWith("-"))).toBe(true);
          },
        ),
      );
    });
  });

  it("una imputación inválida es IMPUTACION_INVALIDA", () => {
    expect(
      total(cargoAnterior(calcular("100", "21", "121"), [{ sucursalId: A, porcentaje: "99" }])),
    ).toBe("IMPUTACION_INVALIDA");
  });

  it("los conceptos: neto e IVA por alícuota, sin cero, y su suma es el total calculado", () => {
    const calculado = calcular("1000", "21", "1260", "50");
    const nombres = conceptosDelComprobante(calculado).map((c) => c.concepto);
    expect(nombres).toEqual(["neto:21", "iva:21", "tributo:1"]);
  });

  it("con dos o más percepciones, el orden en que llegan no cambia los conceptos ni el reparto: se nombran por tipo, siempre en el mismo orden", () => {
    const pedidas = [
      { tipo: "OTRO_TRIBUTO", importe: "7.00", descripcion: "Tasa" },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "30.00" },
      { tipo: "PERCEPCION_IVA", importe: "21.00" },
    ];
    const calcularCon = (lista: readonly unknown[]) => {
      const leidas = leerPercepciones(lista);
      if (leidas === null) throw new Error("percepciones inválidas");
      const r = calcularComprobante({
        tipo: "FACTURA_A",
        lineas: [{ cantidadFacturada: "1", precioNeto: "1000", alicuota: "21" }],
        tributos: tributosDeLaPantalla(leidas),
        totalSegunFactura: "1268.00",
        condicionDeLaEmpresa: "RESPONSABLE_INSCRIPTO",
      });
      if (!r.ok) throw new Error(r.error);
      return r.valor;
    };
    const directo = calcularCon(pedidas);
    const invertido = calcularCon([...pedidas].reverse());
    expect(conceptosDelComprobante(directo)).toEqual(conceptosDelComprobante(invertido));
    expect(conceptosDelComprobante(directo).map((c) => c.concepto)).toEqual([
      "neto:21",
      "iva:21",
      "tributo:1",
      "tributo:2",
      "tributo:3",
    ]);
    // tributo:1 es la percepción de IVA (21), tributo:2 la de Ingresos Brutos (30), tributo:3 «otro» (7)
    expect(conceptosDelComprobante(directo).map((c) => c.importe.unidades)).toEqual([
      100000n,
      21000n,
      2100n,
      3000n,
      700n,
    ]);
    const imputaciones = [
      { sucursalId: B, porcentaje: "40" },
      { sucursalId: A, porcentaje: "60" },
    ];
    expect(total(cargoAnterior(directo, imputaciones))).toEqual(
      total(cargoAnterior(invertido, imputaciones)),
    );
    expect(total(cargoAnterior(directo, imputaciones))).toEqual([`${A}:760.80`, `${B}:507.20`]);
  });

  it("propiedad: lo repartido entre las sucursales suma SIEMPRE el total según la factura, nunca es negativo y no depende del orden en que vengan las filas", () => {
    const sucursales = [A, B, C, null] as const;
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 99_999_999 }),
        fc.constantFrom("21", "10.5", "27", "EXENTO", "NO_GRAVADO"),
        fc.integer({ min: 0, max: 99_999 }),
        fc.array(fc.integer({ min: 1, max: 9_998 }), { minLength: 1, maxLength: 4 }),
        (centavos, alicuota, percepcionEnCentavos, pesos) => {
          const neto = (centavos / 100).toFixed(2);
          const percepcion =
            percepcionEnCentavos === 0 ? null : (percepcionEnCentavos / 100).toFixed(2);
          const calculado = calcular(neto, alicuota, "0.00", percepcion);
          const conTotal = calcular(neto, alicuota, calculado.totalCalculado, percepcion);
          // Los porcentajes: partes proporcionales a `pesos`, la última completa 100,00.
          const suma = pesos.reduce((a, b) => a + b, 0);
          const centesimas = pesos.map((p) => Math.floor((p * 10_000) / (suma + 1)));
          const resto = 10_000 - centesimas.reduce((a, b) => a + b, 0);
          const todas = [...centesimas, resto].filter((c) => c > 0);
          const filas = todas.map((c, i) => ({
            sucursalId: sucursales[i] ?? null,
            porcentaje: `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`,
          }));
          fc.pre(new Set(filas.map((f) => f.sucursalId)).size === filas.length);
          const r = cargoAnterior(conTotal, filas);
          const invertido = cargoAnterior(conTotal, [...filas].reverse());
          expect(r.ok).toBe(true);
          if (!r.ok || !invertido.ok) return;
          const suma100 = r.valor.reduce((a, p) => a + BigInt(p.importe.replace(".", "")), 0n);
          expect(suma100).toBe(BigInt(conTotal.totalSegunFactura.replace(".", "")));
          expect(r.valor.every((p) => BigInt(p.importe.replace(".", "")) > 0n)).toBe(true);
          expect(invertido.valor).toEqual(r.valor);
        },
      ),
    );
  });
});

describe("el cargo del gasto con la regla nueva de centavos (DEC-COM-218)", () => {
  const cargo = (
    calculado: Parameters<typeof repartoDelCargoDelGasto>[0],
    imputaciones: Parameters<typeof repartoDelCargoDelGasto>[1],
  ) => {
    const r = repartoDelCargoDelGasto(calculado, imputaciones, REGLA_VIGENTE);
    return r.ok ? r.valor.map((p) => `${p.sucursalId ?? "-"}:${p.importe}`) : r.error;
  };

  it("el centavo va al mayor resto: 100,01 + IVA en 33,33 / 33,33 / 33,34 %", () => {
    expect(
      cargo(calcular("100.01", "21", "121.01"), [
        { sucursalId: A, porcentaje: "33.33" },
        { sucursalId: B, porcentaje: "33.33" },
        { sucursalId: C, porcentaje: "33.34" },
      ]),
    ).toEqual([`${A}:40.33`, `${B}:40.33`, `${C}:40.35`]);
  });

  it("la diferencia con el papel va a la sucursal de mayor importe, no a la primera", () => {
    expect(
      cargo(calcular("10000", "21", "12100.01"), [
        { sucursalId: A, porcentaje: "40" },
        { sucursalId: B, porcentaje: "60" },
      ]),
    ).toEqual([`${A}:4840.00`, `${B}:7260.01`]);
    expect(
      cargo(calcular("10000", "21", "12099.99"), [
        { sucursalId: A, porcentaje: "40" },
        { sucursalId: B, porcentaje: "60" },
      ]),
    ).toEqual([`${A}:4840.00`, `${B}:7259.99`]);
  });

  it("si empatan en importe, la diferencia va a la primera del orden fijo", () => {
    expect(
      cargo(calcular("10000", "21", "12100.01"), [
        { sucursalId: B, porcentaje: "50" },
        { sucursalId: A, porcentaje: "50" },
      ]),
    ).toEqual([`${A}:6050.01`, `${B}:6050.00`]);
  });
});

describe("repartir un gasto en rubros por porcentaje (DEC-COM-277)", () => {
  const renglones = (...porcentajes: string[]) =>
    porcentajes.map((porcentaje) => ({ porcentaje, alicuota: "21" }));
  const netos = (total: string, ...porcentajes: string[]) => {
    const r = renglonesConSuNeto(total, renglones(...porcentajes), "neto");
    return r.ok ? r.valor.map((x) => x["neto"]) : r.error;
  };

  it("reparte al centavo: mayor resto y, si empatan, el de mayor importe; suma exacto", () => {
    expect(netos("100.01", "33.33", "33.33", "33.34")).toEqual(["33.33", "33.33", "33.35"]);
    expect(netos("0.05", "50", "50")).toEqual(["0.03", "0.02"]);
    expect(netos("1000", "60", "40")).toEqual(["600.00", "400.00"]);
  });

  it("rechaza porcentajes que no suman 100, vacíos o mal escritos", () => {
    expect(netos("100", "60", "39.99")).toBe("REPARTO_EN_RUBROS_INVALIDO");
    expect(netos("100", "50.001", "49.999")).toBe("REPARTO_EN_RUBROS_INVALIDO");
  });

  it("un rubro en cero (por porcentaje o porque su parte da $ 0,00) se avisa aparte", () => {
    expect(netos("100", "100", "0")).toBe("RUBRO_SIN_IMPORTE");
    expect(netos("100", "100", "0.00")).toBe("RUBRO_SIN_IMPORTE");
    expect(netos("10", "99.99", "0.01")).toBe("RUBRO_SIN_IMPORTE");
    expect(netos("0.01", "50", "50")).toBe("RUBRO_SIN_IMPORTE");
  });

  it("no mezcla las dos formas ni alícuotas distintas, y el neto a repartir es mayor que cero", () => {
    const de = (neto: unknown, filas: unknown[]) => {
      const r = renglonesConSuNeto(neto, filas, "neto");
      return r.ok ? "ok" : r.error;
    };
    expect(de("100", [{ porcentaje: "100", neto: "1" }])).toBe("RENGLONES_INVALIDOS");
    expect(de(undefined, [{ porcentaje: "100" }])).toBe("RENGLONES_INVALIDOS");
    expect(de("0", [{ porcentaje: "100" }])).toBe("RENGLONES_INVALIDOS");
    expect(
      de("100", [
        { porcentaje: "50", alicuota: "21" },
        { porcentaje: "50", alicuota: "10.5" },
      ]),
    ).toBe("RENGLONES_INVALIDOS");
  });
});

describe("leer un gasto: período para los informes, imputaciones y huella exacta", () => {
  const leido = (cambios: Record<string, unknown> = {}) => {
    const r = leerGasto(pedido(cambios));
    if (!r.ok) throw new Error(r.error);
    return r.valor;
  };

  it("el período del gasto para los informes queda solo si vino", () => {
    expect(Object.keys(leido())).toStrictEqual(["factura", "rubros", "periodo", "imputaciones"]);
    expect(leido({ periodoDelGasto: null })).not.toHaveProperty("periodoDeInformes");
    expect(leido({ periodoDelGasto: "2027-03" }).periodoDeInformes).toBe("2027-03-01");
    expect(leerGasto(pedido({ periodoDelGasto: "2027-13" }))).toStrictEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
  });

  it("la huella es la de la factura más rubros, período, reparto ordenado y período de informes", () => {
    const gasto = leido({
      periodo: "2026-11",
      periodoDelGasto: "2027-03",
      imputaciones: [
        { sucursalId: null, porcentaje: "10" },
        { sucursalId: B, porcentaje: "30" },
        { sucursalId: A, porcentaje: "60" },
      ],
    });
    const campos = [
      "prov",
      ...camposDeHuellaDeFactura(gasto.factura),
      JSON.stringify([RUBRO]),
      "2026-11-01",
      JSON.stringify([
        [null, "10"],
        [A, "60"],
        [B, "30"],
      ]),
    ];
    expect(huellaDelGasto("prov", gasto)).toBe(
      huellaDeComando("registrar_gasto", [...campos, "periodo-del-gasto:2027-03-01"], []),
    );
    const sin = { ...gasto };
    delete (sin as { periodoDeInformes?: string }).periodoDeInformes;
    expect(huellaDelGasto("prov", sin)).toBe(huellaDeComando("registrar_gasto", campos, []));
  });

  it("las imputaciones: de una a cien filas, sucursal con forma de identificador o sin sucursal", () => {
    const fila = { sucursalId: A, porcentaje: "1" };
    expect(leerImputaciones([])).toBeNull();
    expect(leerImputaciones("x")).toBeNull();
    expect(leerImputaciones({ length: 1 })).toBeNull();
    expect(leerImputaciones(Array.from({ length: 100 }, () => fila))).toStrictEqual(
      Array.from({ length: 100 }, () => fila),
    );
    expect(leerImputaciones(Array.from({ length: 101 }, () => fila))).toBeNull();
    expect(leerImputaciones([{ porcentaje: "100" }])).toStrictEqual([
      { sucursalId: null, porcentaje: "100" },
    ]);
    expect(leerImputaciones([{ sucursalId: "x", porcentaje: "100" }])).toBeNull();
    expect(leerImputaciones([{ sucursalId: 1, porcentaje: "100" }])).toBeNull();
    expect(leerImputaciones([{ sucursalId: A, porcentaje: 100 }])).toBeNull();
  });

  it("un renglón que no es un objeto se trata como vacío", () => {
    for (const renglon of [null, "x", 7]) {
      expect(leerGasto(pedido({ renglones: [renglon] }))).toStrictEqual({
        ok: false,
        error: "RUBRO_DE_GASTO_NO_ENCONTRADO",
      });
    }
    const lista = Object.assign([], { rubroId: RUBRO, neto: "10000", alicuota: "21" });
    expect(leerGasto(pedido({ renglones: [lista] }))).toStrictEqual({
      ok: false,
      error: "RUBRO_DE_GASTO_NO_ENCONTRADO",
    });
  });
});

describe("renglonesConSuNeto: cada rechazo con su código", () => {
  const error = (neto: unknown, renglones: unknown[]) => {
    const r = renglonesConSuNeto(neto, renglones, "neto");
    return r.ok ? "OK" : r.error;
  };

  it("sin neto a repartir los renglones salen como vinieron; un porcentaje suelto se rechaza", () => {
    for (const neto of [undefined, null]) {
      expect(renglonesConSuNeto(neto, [{ neto: "1" }, { neto: "2" }], "neto")).toStrictEqual({
        ok: true,
        valor: [{ neto: "1" }, { neto: "2" }],
      });
      expect(error(neto, [{ neto: "1" }, { porcentaje: "100" }])).toBe("RENGLONES_INVALIDOS");
    }
  });

  it("con neto a repartir devuelve solo el neto calculado, sin el porcentaje", () => {
    expect(
      renglonesConSuNeto("100", [{ porcentaje: "25", a: 1 }, { porcentaje: "75" }], "precioNeto"),
    ).toStrictEqual({
      ok: true,
      valor: [{ a: 1, precioNeto: "25.00" }, { precioNeto: "75.00" }],
    });
  });

  it("rechaza", () => {
    const entero = [{ porcentaje: "100" }];
    expect(error(100, entero)).toBe("RENGLONES_INVALIDOS");
    expect(error("x", entero)).toBe("RENGLONES_INVALIDOS");
    expect(error("0", entero)).toBe("RENGLONES_INVALIDOS");
    expect(error("100", [{ porcentaje: "50" }, { porcentaje: "50", neto: "1" }])).toBe(
      "RENGLONES_INVALIDOS",
    );
    expect(error("100", [{ porcentaje: 100 }])).toBe("REPARTO_EN_RUBROS_INVALIDO");
    expect(error("100", [{}])).toBe("REPARTO_EN_RUBROS_INVALIDO");
    expect(error("100", [{ porcentaje: "00" }])).toBe("RUBRO_SIN_IMPORTE");
    expect(error("100", [{ porcentaje: "0.00" }])).toBe("RUBRO_SIN_IMPORTE");
    expect(error("100", [{ porcentaje: "0." }])).toBe("RUBRO_SIN_IMPORTE");
    // Un porcentaje que solo empieza o termina en cero no es cero.
    expect(error("100", [{ porcentaje: "0.5" }, { porcentaje: "99.5" }])).toBe("OK");
    expect(error("100", [{ porcentaje: "90" }, { porcentaje: "10" }])).toBe("OK");
    expect(error("100", [{ porcentaje: "x0" }])).toBe("REPARTO_EN_RUBROS_INVALIDO");
  });
});

import { describe, expect, it } from "vitest";
import type { CampoDelArchivo } from "./encabezados";
import { interpretarFila } from "./fila-importada";

type Celdas = Partial<Record<CampoDelArchivo, string | null>>;

/** Una factura B del CSV que cierra exacto; cada prueba cambia solo lo que prueba. */
const BASE: Celdas = {
  fecha: "2026-11-02",
  tipo: "6",
  puntoDeVenta: "1",
  numeroDesde: "10",
  numeroHasta: "10",
  cae: "70000000000001",
  tipoDeDocumento: "96",
  numeroDeDocumento: "30111222",
  denominacion: "Cliente de Prueba",
  tipoDeCambio: "1,00",
  moneda: "$",
  neto21: "1000,00",
  iva21: "210,00",
  netoGravadoTotal: "1000,00",
  noGravado: "0,00",
  exento: "0,00",
  otrosTributos: "0,00",
  totalIva: "210,00",
  total: "1210,00",
};

function fila(cambios: Celdas = {}, formato: "CSV" | "EXCEL" = "CSV") {
  return interpretarFila(
    7,
    new Map(Object.entries({ ...BASE, ...cambios }) as [CampoDelArchivo, string | null][]),
    formato,
  );
}
const valor = (cambios: Celdas = {}) => {
  const r = fila(cambios);
  if (!r.ok) throw new Error(`se esperaba leer la fila: ${r.error}`);
  return r.valor;
};
const motivo = (cambios: Celdas) => {
  const r = fila(cambios);
  return r.ok ? "LEYO" : r.error;
};

describe("una fila que cierra", () => {
  it("queda en el modelo interno con el IVA de ARCA y el calculado, y sin alarma", () => {
    const f = valor();
    expect(f).toMatchObject({
      filaDeOrigen: 7,
      puntoDeVenta: 1,
      tipo: "FACTURA_B",
      numero: 10,
      fecha: "2026-11-02",
      cae: "70000000000001",
      receptor: { codigoDeTipoDeDocumento: 96, numero: "30111222" },
      denominacion: "Cliente de Prueba",
      netoGravadoTotalEnCentavos: 100_000n,
      ivaTotalDeArcaEnCentavos: 21_000n,
      ivaTotalCalculadoEnCentavos: 21_000n,
      totalEnCentavos: 121_000n,
      reintegro: null,
      soloConElTotal: false,
      conAlarma: false,
    });
    expect(f.importesPorAlicuota).toEqual([
      {
        alicuota: "21",
        netoEnCentavos: 100_000n,
        ivaDeArcaEnCentavos: 21_000n,
        ivaCalculadoEnCentavos: 21_000n,
      },
    ]);
    expect(Object.values(f.diferencias)).toEqual([0n, 0n, 0n, 0n]);
  });

  it("las alícuotas informadas salen en el orden de siempre y la de 0 % no lleva IVA", () => {
    const f = valor({
      neto0: "100,00",
      neto10_5: "200,00",
      iva10_5: "21,00",
      neto21: "1000,00",
      netoGravadoTotal: "1300,00",
      totalIva: "231,00",
      total: "1531,00",
    });
    expect(f.importesPorAlicuota.map((i) => i.alicuota)).toEqual(["0", "10.5", "21"]);
    expect(f.importesPorAlicuota[0]).toMatchObject({
      ivaDeArcaEnCentavos: 0n,
      ivaCalculadoEnCentavos: 0n,
    });
    expect(f.conAlarma).toBe(false);
  });

  it("el IVA calculado se redondea POR ALÍCUOTA (la mitad sube) y se guarda aparte del de ARCA", () => {
    // 10,5 % de 0,10 = 0,0105 → 0,01; 21 % de 0,50 = 0,105 → 0,11 (la mitad sube).
    const f = valor({
      neto10_5: "0,10",
      iva10_5: "0,02",
      neto21: "0,50",
      iva21: "0,10",
      netoGravadoTotal: "0,60",
      totalIva: "0,12",
      total: "0,72",
    });
    const por = Object.fromEntries(f.importesPorAlicuota.map((i) => [i.alicuota, i]));
    expect(por["10.5"]?.ivaCalculadoEnCentavos).toBe(1n);
    expect(por["21"]?.ivaCalculadoEnCentavos).toBe(11n);
    expect(f.ivaTotalCalculadoEnCentavos).toBe(12n);
    expect(f.ivaTotalDeArcaEnCentavos).toBe(12n);
  });
});

describe("la tolerancia de cierre (DEC-CVC-024): 0,10 sin marca, 0,11 con marca", () => {
  it.each([
    ["1210,00", false],
    ["1210,05", false],
    ["1210,10", false],
    ["1210,11", true],
    ["1209,89", true],
    ["1209,90", false],
  ])("total %s del papel contra 1210,00 de partes: ¿alarma? %s", (total, alarma) => {
    const f = valor({ total });
    expect(f.conAlarma).toBe(alarma);
    expect(f.reintegro).toBeNull();
  });

  it("la diferencia de IVA contra el calculado también enciende la MISMA marca", () => {
    // El IVA de ARCA es 0,11 mayor que el calculado y el total ya lo incluye: cierra, pero el IVA difiere.
    const f = valor({ iva21: "210,11", totalIva: "210,11", total: "1210,11" });
    expect(f.diferencias.cierreContraElTotal).toBe(0n);
    expect(f.diferencias.ivaDeArcaContraElCalculado).toBe(11n);
    expect(f.conAlarma).toBe(true);
  });

  it("los controles de neto y de IVA por alícuota contra sus totales también cuentan", () => {
    expect(
      valor({ netoGravadoTotal: "1000,11", total: "1210,11" }).diferencias
        .netoPorAlicuotaContraElTotal,
    ).toBe(11n);
    expect(valor({ netoGravadoTotal: "1000,11", total: "1210,11" }).conAlarma).toBe(true);
    expect(
      valor({ totalIva: "210,11", total: "1210,11" }).diferencias.ivaPorAlicuotaContraElTotal,
    ).toBe(11n);
  });

  it("no redondea ni «arregla» para cerrar: guarda lo que informa ARCA", () => {
    const f = valor({ total: "1210,05" });
    expect(f.totalEnCentavos).toBe(121_005n);
    expect(f.ivaTotalDeArcaEnCentavos).toBe(21_000n);
  });
});

describe("tiques", () => {
  it("el 83 sin CAE ni documento entra", () => {
    const f = valor({
      tipo: "83",
      cae: null,
      tipoDeDocumento: null,
      numeroDeDocumento: null,
      denominacion: null,
    });
    expect(f).toMatchObject({
      tipo: "TIQUE",
      cae: null,
      receptor: null,
      denominacion: null,
      conAlarma: false,
    });
  });

  it("el 81 sin CAE y con el documento del receptor entra", () => {
    const f = valor({
      tipo: "81",
      cae: null,
      tipoDeDocumento: "80",
      numeroDeDocumento: "20123456786",
    });
    expect(f).toMatchObject({
      tipo: "TIQUE_FACTURA_A",
      cae: null,
      receptor: { codigoDeTipoDeDocumento: 80, numero: "20123456786" },
    });
  });

  it("un tique sin neto ni IVA entra SOLO con el total y no se controla", () => {
    const f = valor({
      tipo: "83",
      cae: null,
      tipoDeDocumento: null,
      numeroDeDocumento: null,
      neto21: null,
      iva21: null,
      netoGravadoTotal: "0,00",
      totalIva: "0,00",
      total: "800,00",
    });
    expect(f.soloConElTotal).toBe(true);
    expect(f.conAlarma).toBe(false);
    expect(Object.values(f.diferencias)).toEqual([0n, 0n, 0n, 0n]);
  });

  it("una factura B sin neto ni IVA pero con total NO es «solo con el total»: lleva la alarma", () => {
    const f = valor({
      neto21: null,
      iva21: null,
      netoGravadoTotal: "0,00",
      totalIva: "0,00",
      total: "800,00",
    });
    expect(f.soloConElTotal).toBe(false);
    expect(f.conAlarma).toBe(true);
  });
});

describe("factura T (195)", () => {
  const T: Celdas = {
    tipo: "195",
    tipoDeDocumento: "94",
    numeroDeDocumento: "123456789",
    neto21: "628099,19",
    iva21: "131900,83",
    netoGravadoTotal: "628099,19",
    totalIva: "131900,83",
    total: "628099,17",
  };

  it("guarda neto, IVA y total tal como vienen y el reintegro derivado (suma − total), marcado como derivado", () => {
    const f = valor(T);
    expect(f.tipo).toBe("FACTURA_T");
    expect(f.netoGravadoTotalEnCentavos).toBe(62_809_919n);
    expect(f.ivaTotalDeArcaEnCentavos).toBe(13_190_083n);
    expect(f.totalEnCentavos).toBe(62_809_917n);
    expect(f.reintegro).toEqual({ importeEnCentavos: 13_190_085n, derivado: true });
    expect(f.diferencias.cierreContraElTotal).toBe(0n);
    expect(f.conAlarma).toBe(false);
  });

  it("si el total sí cierra, no se inventa ningún reintegro", () => {
    expect(valor({ ...T, total: "760000,02" }).reintegro).toBeNull();
  });

  it("un reintegro no se deriva en ningún otro tipo: ahí la diferencia es una alarma", () => {
    const f = valor({ ...T, tipo: "6" });
    expect(f.reintegro).toBeNull();
    expect(f.conAlarma).toBe(true);
  });

  it("un total MAYOR que la suma en la T no es un reintegro: queda la alarma", () => {
    const f = valor({ ...T, total: "800000,00" });
    expect(f.reintegro).toBeNull();
    expect(f.conAlarma).toBe(true);
  });
});

describe("notas", () => {
  const NC: Celdas = { tipo: "8" };
  it("la nota de crédito con importes positivos entra como nota, sin invertir el signo", () => {
    const f = valor(NC);
    expect(f.tipo).toBe("NOTA_CREDITO_B");
    expect(f.totalEnCentavos).toBe(121_000n);
  });
  it("una nota con algún importe negativo va a «signo no esperado»", () => {
    expect(motivo({ ...NC, total: "-1210,00" })).toBe("SIGNO_NO_ESPERADO");
    expect(motivo({ ...NC, iva21: "-210,00" })).toBe("SIGNO_NO_ESPERADO");
    expect(motivo({ tipo: "7", otrosTributos: "-1,00" })).toBe("SIGNO_NO_ESPERADO");
  });
  it("un importe negativo en una factura o un tique es un importe inválido (no una nota)", () => {
    expect(motivo({ total: "-1210,00" })).toBe("IMPORTE_INVALIDO");
    expect(motivo({ tipo: "83", total: "-5,00" })).toBe("IMPORTE_INVALIDO");
  });
});

describe("lo que va a «Con problemas» (no se corrige ni se adivina)", () => {
  it.each([
    [{ tipo: "82" }, "TIPO_NO_SOPORTADO"],
    [{ tipo: "196" }, "TIPO_NO_SOPORTADO"],
    [{ tipo: null }, "TIPO_NO_SOPORTADO"],
    [{ fecha: "2026-02-31" }, "FECHA_INVALIDA"],
    [{ fecha: null }, "FECHA_INVALIDA"],
    [{ puntoDeVenta: "0" }, "PUNTO_DE_VENTA_INVALIDO"],
    [{ puntoDeVenta: "100000" }, "PUNTO_DE_VENTA_INVALIDO"],
    [{ puntoDeVenta: null }, "PUNTO_DE_VENTA_INVALIDO"],
    [{ numeroDesde: "0" }, "NUMERO_INVALIDO"],
    [{ numeroDesde: "100000000", numeroHasta: "100000000" }, "NUMERO_INVALIDO"],
    [{ numeroHasta: null }, "NUMERO_INVALIDO"],
    [{ numeroDesde: null }, "NUMERO_INVALIDO"],
    [{ numeroHasta: "20" }, "RANGO_DE_NUMEROS"],
    [{ numeroHasta: "9" }, "RANGO_DE_NUMEROS"],
    [{ moneda: "DOL" }, "MONEDA_DISTINTA_DE_PESOS"],
    [{ moneda: null }, "MONEDA_DISTINTA_DE_PESOS"],
    [{ tipoDeCambio: "2,50" }, "MONEDA_DISTINTA_DE_PESOS"],
    [{ tipoDeCambio: "x" }, "TIPO_DE_CAMBIO_INVALIDO"],
    [{ cae: "123" }, "CAE_INVALIDO"],
    [{ cae: "7000000000000a" }, "CAE_INVALIDO"],
    [{ tipoDeDocumento: "95" }, "DOCUMENTO_NO_SOPORTADO"],
    [{ tipoDeDocumento: "96", numeroDeDocumento: null }, "DOCUMENTO_INVALIDO"],
    [{ tipoDeDocumento: "96", numeroDeDocumento: "12 34" }, "DOCUMENTO_INVALIDO"],
    [{ tipoDeDocumento: "80", numeroDeDocumento: "20123456789" }, "DOCUMENTO_INVALIDO"],
    [{ tipoDeDocumento: null, numeroDeDocumento: "30111222" }, "DOCUMENTO_INVALIDO"],
    [{ denominacion: "x".repeat(201) }, "DENOMINACION_INVALIDA"],
    [{ denominacion: "Cliente\u0007" }, "DENOMINACION_INVALIDA"],
    [{ total: null }, "IMPORTE_INVALIDO"],
    [{ total: "abc" }, "IMPORTE_INVALIDO"],
    [{ neto21: "1.5.0" }, "IMPORTE_INVALIDO"],
    [{ iva21: "1,234" }, "IMPORTE_INVALIDO"],
  ] as [Celdas, string][])("%j → %s", (cambios, esperado) => {
    expect(motivo(cambios)).toBe(esperado);
  });

  it("sin identificar (99) no lleva documento, venga el número que venga; sin tipo ni número tampoco", () => {
    expect(valor({ tipoDeDocumento: "99", numeroDeDocumento: "0" }).receptor).toBeNull();
    expect(valor({ tipoDeDocumento: "99", numeroDeDocumento: null }).receptor).toBeNull();
    expect(valor({ tipoDeDocumento: null, numeroDeDocumento: null }).receptor).toBeNull();
    expect(valor({ tipoDeDocumento: null, numeroDeDocumento: "0" }).receptor).toBeNull();
  });

  it("el CAE vacío es ausente; con 14 dígitos entra", () => {
    expect(valor({ cae: null }).cae).toBeNull();
    expect(valor({ cae: "01234567890123" }).cae).toBe("01234567890123");
  });

  it("el tipo de cambio de 1 con cualquier escala, o vacío, vale", () => {
    for (const cambio of ["1", "1,00", "1,000000", null])
      expect(motivo({ tipoDeCambio: cambio }), String(cambio)).toBe("LEYO");
  });
});

describe("las mismas reglas para el Excel (fecha texto, tipo con nombre, documento en texto)", () => {
  it("lee una fila del Excel y llega a lo mismo que la del CSV", () => {
    const excel = interpretarFila(
      7,
      new Map(
        Object.entries({
          ...BASE,
          fecha: "02/11/2026",
          tipo: "6 - Factura B",
          tipoDeDocumento: "DNI",
          tipoDeCambio: "1.00",
          neto21: "1000.00",
          iva21: "210.00",
          netoGravadoTotal: "1000.00",
          noGravado: "0.00",
          exento: "0.00",
          otrosTributos: "0.00",
          totalIva: "210.00",
          total: "1210.00",
        }) as [CampoDelArchivo, string | null][],
      ),
      "EXCEL",
    );
    expect(excel.ok && excel.valor).toEqual(valor());
  });
});

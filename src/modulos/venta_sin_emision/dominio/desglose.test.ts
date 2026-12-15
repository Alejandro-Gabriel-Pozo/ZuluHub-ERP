import { describe, expect, it } from "vitest";
import {
  calcularDesglose,
  centavosDeUnImporte,
  importeATextoDeCentavos,
  ivaDeUnNeto,
  LINEAS_MAXIMAS_POR_COMPROBANTE,
} from "./desglose";

const CONCEPTO = "11111111-1111-4111-8111-111111111111";
const linea = (importe: string, alicuota = "21") => ({ conceptoId: CONCEPTO, alicuota, importe });

describe("importes en centavos", () => {
  it("lee hasta dos decimales y nunca acepta cero, negativos, más decimales ni notación científica", () => {
    expect(centavosDeUnImporte("1000.00")).toBe(100_000n);
    expect(centavosDeUnImporte("0.01")).toBe(1n);
    expect(centavosDeUnImporte("12")).toBe(1200n);
    for (const malo of ["0", "0.00", "-1", "1.234", "1e3", "", " 1", "1,5", "abc", "+1"]) {
      expect(centavosDeUnImporte(malo), malo).toBeNull();
    }
  });

  it("el tope es lo que cabe en numeric(18,2): 10^16 pesos no entra, un centavo menos sí", () => {
    expect(centavosDeUnImporte("9999999999999999.99")).toBe(10n ** 18n - 1n);
    expect(centavosDeUnImporte("10000000000000000.00")).toBeNull();
  });

  it("vuelve a texto con dos decimales", () => {
    expect(importeATextoDeCentavos(121_000n)).toBe("1210.00");
    expect(importeATextoDeCentavos(5n)).toBe("0.05");
  });
});

describe("IVA de un neto: neto × alícuota, al centavo y hacia arriba en la mitad", () => {
  it("las ocho alícuotas", () => {
    expect(ivaDeUnNeto(100_000n, "21")).toBe(21_000n);
    expect(ivaDeUnNeto(100_000n, "27")).toBe(27_000n);
    expect(ivaDeUnNeto(100_000n, "10.5")).toBe(10_500n);
    expect(ivaDeUnNeto(100_000n, "5")).toBe(5_000n);
    expect(ivaDeUnNeto(100_000n, "2.5")).toBe(2_500n);
    expect(ivaDeUnNeto(100_000n, "0")).toBe(0n);
    expect(ivaDeUnNeto(100_000n, "EXENTO")).toBe(0n);
    expect(ivaDeUnNeto(100_000n, "NO_GRAVADO")).toBe(0n);
  });

  it("la mitad de un centavo sube y menos de la mitad baja", () => {
    // 0,05 × 10,5 % = 0,00525 → 0,01; 0,04 × 10,5 % = 0,0042 → 0,00.
    expect(ivaDeUnNeto(5n, "10.5")).toBe(1n);
    expect(ivaDeUnNeto(4n, "10.5")).toBe(0n);
    // 0,50 × 21 % = 0,105 → 0,11 (justo la mitad); 0,49 × 21 % = 0,1029 → 0,10.
    expect(ivaDeUnNeto(50n, "21")).toBe(11n);
    expect(ivaDeUnNeto(49n, "21")).toBe(10n);
    // 0,02 × 2,5 % = 0,0005 → 0,00; 0,20 × 2,5 % = 0,005 → 0,01.
    expect(ivaDeUnNeto(2n, "2.5")).toBe(0n);
    expect(ivaDeUnNeto(20n, "2.5")).toBe(1n);
  });
});

describe("desglose de un comprobante", () => {
  it("factura A de una línea: neto 1.000,00 + IVA 210,00 = 1.210,00, con su importe por alícuota", () => {
    const r = calcularDesglose("FACTURA_A", [linea("1000.00")]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor).toMatchObject({
      netoGravadoEnCentavos: 100_000n,
      ivaEnCentavos: 21_000n,
      noGravadoEnCentavos: 0n,
      exentoEnCentavos: 0n,
      totalEnCentavos: 121_000n,
    });
    expect(r.valor.porAlicuota).toEqual([
      { alicuota: "21", netoEnCentavos: 100_000n, ivaEnCentavos: 21_000n },
    ]);
    expect(r.valor.lineas.map((l) => l.numero)).toEqual([1]);
  });

  it("varias líneas, alícuotas, exento y no gravado: cada importe va a su columna y el total cierra", () => {
    const r = calcularDesglose("FACTURA_A", [
      linea("100.00", "21"),
      linea("200.00", "10.5"),
      linea("50.00", "EXENTO"),
      linea("30.00", "NO_GRAVADO"),
      linea("100.00", "21"),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.netoGravadoEnCentavos).toBe(40_000n);
    expect(r.valor.exentoEnCentavos).toBe(5_000n);
    expect(r.valor.noGravadoEnCentavos).toBe(3_000n);
    expect(r.valor.ivaEnCentavos).toBe(4_200n + 2_100n);
    expect(r.valor.totalEnCentavos).toBe(40_000n + 5_000n + 3_000n + 6_300n);
    // Agrupado por alícuota y en el orden de la lista de alícuotas (21 dos veces, una sola fila).
    expect(r.valor.porAlicuota.map((i) => i.alicuota)).toEqual([
      "10.5",
      "21",
      "EXENTO",
      "NO_GRAVADO",
    ]);
    expect(r.valor.porAlicuota.find((i) => i.alicuota === "21")).toEqual({
      alicuota: "21",
      netoEnCentavos: 20_000n,
      ivaEnCentavos: 4_200n,
    });
  });

  it("el IVA se calcula por alícuota y se reparte entre las líneas por restos mayores: tres líneas de 0,10 al 5 % suman 0,02 (no 0,03) y las partes suman exacto", () => {
    const r = calcularDesglose("FACTURA_A", [
      linea("0.10", "5"),
      linea("0.10", "5"),
      linea("0.10", "5"),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.ivaEnCentavos).toBe(2n);
    expect(r.valor.lineas.map((l) => l.ivaEnCentavos)).toEqual([1n, 1n, 0n]);
    expect(r.valor.porAlicuota).toEqual([
      { alicuota: "5", netoEnCentavos: 30n, ivaEnCentavos: 2n },
    ]);
  });

  it("alícuotas distintas se calculan cada una por su lado; varias líneas de la misma alícuota comparten el redondeo", () => {
    const r = calcularDesglose("FACTURA_A", [
      linea("0.05", "10.5"),
      linea("100.00", "21"),
      linea("0.05", "10.5"),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 10,5 %: 0,10 × 10,5 % = 0,0105 → 0,01 repartido entre dos líneas; 21 %: 100,00 → 21,00.
    expect(r.valor.lineas.map((l) => l.ivaEnCentavos)).toEqual([1n, 2_100n, 0n]);
    expect(r.valor.ivaEnCentavos).toBe(2_101n);
  });

  it("con letra B el importe es el total con IVA incluido: neto = importe ÷ (1 + alícuota) y IVA = importe − neto, y neto + IVA es siempre el importe", () => {
    for (const tipo of ["FACTURA_B", "NOTA_CREDITO_B", "NOTA_DEBITO_B"] as const) {
      const r = calcularDesglose(tipo, [linea("1210.00", "21")]);
      expect(r.ok, tipo).toBe(true);
      if (!r.ok) continue;
      expect(r.valor).toMatchObject({
        netoGravadoEnCentavos: 100_000n,
        ivaEnCentavos: 21_000n,
        totalEnCentavos: 121_000n,
      });
    }
  });

  it("los dos ejemplos del brief con letra B: $ 10.000.000,00 y $ 9.999.999,99 al 21 %", () => {
    const tope = calcularDesglose("FACTURA_B", [linea("10000000.00")]);
    expect(
      tope.ok && [
        tope.valor.netoGravadoEnCentavos,
        tope.valor.ivaEnCentavos,
        tope.valor.totalEnCentavos,
      ],
    ).toEqual([826_446_281n, 173_553_719n, 1_000_000_000n]);
    const debajo = calcularDesglose("FACTURA_B", [linea("9999999.99")]);
    expect(
      debajo.ok && [
        debajo.valor.netoGravadoEnCentavos,
        debajo.valor.ivaEnCentavos,
        debajo.valor.totalEnCentavos,
      ],
    ).toEqual([826_446_280n, 173_553_719n, 999_999_999n]);
  });

  it("con letra B y alícuota 10,5 %, exento o no gravado: el neto sale de dividir por 1,105 y lo que no lleva IVA queda entero", () => {
    const r = calcularDesglose("FACTURA_B", [
      linea("110.50", "10.5"),
      linea("50.00", "EXENTO"),
      linea("30.00", "NO_GRAVADO"),
      linea("7.00", "0"),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.exentoEnCentavos).toBe(5_000n);
    expect(r.valor.noGravadoEnCentavos).toBe(3_000n);
    expect(r.valor.netoGravadoEnCentavos).toBe(10_000n + 700n);
    expect(r.valor.ivaEnCentavos).toBe(1_050n);
    expect(r.valor.totalEnCentavos).toBe(11_050n + 5_000n + 3_000n + 700n);
  });

  it("con letra B también por alícuota: tres líneas de 0,05 al 10,5 % tienen neto 0,14 en total (no 0,15) y cada línea suma su importe", () => {
    const r = calcularDesglose("FACTURA_B", [
      linea("0.05", "10.5"),
      linea("0.05", "10.5"),
      linea("0.05", "10.5"),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.netoGravadoEnCentavos).toBe(14n);
    expect(r.valor.ivaEnCentavos).toBe(1n);
    expect(r.valor.lineas.map((l) => l.netoEnCentavos)).toEqual([5n, 5n, 4n]);
    expect(r.valor.lineas.map((l) => l.netoEnCentavos + l.ivaEnCentavos)).toEqual([5n, 5n, 5n]);
    expect(r.valor.totalEnCentavos).toBe(15n);
  });

  it("la mitad de un centavo del neto sube: 1,05 al 5 % tiene neto 1,00 y 0,21 al 5 %, neto 0,20 con IVA 0,01", () => {
    const a = calcularDesglose("FACTURA_B", [linea("1.05", "5")]);
    expect(a.ok && [a.valor.netoGravadoEnCentavos, a.valor.ivaEnCentavos]).toEqual([100n, 5n]);
    const b = calcularDesglose("FACTURA_B", [linea("0.21", "5")]);
    expect(b.ok && [b.valor.netoGravadoEnCentavos, b.valor.ivaEnCentavos]).toEqual([20n, 1n]);
  });

  it("con letra C no se discrimina IVA: el IVA es cero y el total es la suma de los importes", () => {
    for (const tipo of ["FACTURA_C", "NOTA_CREDITO_C", "NOTA_DEBITO_C"] as const) {
      const r = calcularDesglose(tipo, [linea("1210.00", "21")]);
      expect(r.ok, tipo).toBe(true);
      if (!r.ok) continue;
      expect(r.valor).toMatchObject({
        netoGravadoEnCentavos: 121_000n,
        ivaEnCentavos: 0n,
        totalEnCentavos: 121_000n,
      });
    }
  });

  it("rechaza sin líneas, con demasiadas, con un importe o una alícuota inválidos y con un total fuera de rango", () => {
    expect(calcularDesglose("FACTURA_A", [])).toEqual({ ok: false, error: "SIN_LINEAS" });
    const muchas = Array.from({ length: LINEAS_MAXIMAS_POR_COMPROBANTE + 1 }, () => linea("1.00"));
    expect(calcularDesglose("FACTURA_A", muchas)).toEqual({
      ok: false,
      error: "DEMASIADAS_LINEAS",
    });
    expect(
      calcularDesglose(
        "FACTURA_A",
        Array.from({ length: LINEAS_MAXIMAS_POR_COMPROBANTE }, () => linea("1.00")),
      ).ok,
    ).toBe(true);
    expect(calcularDesglose("FACTURA_A", [linea("0.00")])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
    expect(calcularDesglose("FACTURA_A", [linea("1.001")])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
    expect(calcularDesglose("FACTURA_A", [linea("1.00", "22")])).toEqual({
      ok: false,
      error: "ALICUOTA_INVALIDA",
    });
    expect(
      calcularDesglose("FACTURA_A", [
        linea("9999999999999999.99", "EXENTO"),
        linea("1.00", "EXENTO"),
      ]),
    ).toEqual({
      ok: false,
      error: "TOTAL_FUERA_DE_RANGO",
    });
  });

  it("es una función pura: el mismo pedido da lo mismo", () => {
    const lineas = [linea("123.45"), linea("0.07", "5")];
    expect(calcularDesglose("FACTURA_A", lineas)).toEqual(calcularDesglose("FACTURA_A", lineas));
  });
});

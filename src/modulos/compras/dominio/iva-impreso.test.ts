import { describe, expect, it } from "vitest";
import { calcularComprobante, type EntradaDeComprobante } from "./comprobante";
import { toleranciaDelIvaImpreso } from "./iva-impreso";

// El ejemplo del dueño: neto 100.000 al 21 %, calculado 21.000,00.
const factura = (
  importe: string | null,
  extra: Partial<EntradaDeComprobante> & { motivo?: string } = {},
) =>
  calcularComprobante({
    tipo: "FACTURA_A",
    lineas: [{ cantidadFacturada: "1", precioNeto: "100000", alicuota: "21" }],
    totalSegunFactura: "121002.50",
    condicionDeLaEmpresa: "RESPONSABLE_INSCRIPTO",
    ivaImpreso:
      importe === null ? null : { importes: [{ alicuota: "21", importe }], motivo: extra.motivo },
    ...extra,
  });
const valor = (r: ReturnType<typeof factura>) => {
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const error = (r: ReturnType<typeof factura>) => (r.ok ? "ok" : r.error);

describe("IVA impreso (A-68)", () => {
  it("la tolerancia es $ 1 o 0,01 % del calculado, lo que sea mayor", () => {
    expect(toleranciaDelIvaImpreso(0n)).toBe(100n);
    expect(toleranciaDelIvaImpreso(2_100_000n)).toBe(210n);
  });

  it("impreso mayor, fuera de la tolerancia: pide motivo; con él, la deuda es el papel y el computable queda en el tope", () => {
    expect(error(factura("21002.50"))).toBe("IVA_IMPRESO_SIN_MOTIVO");
    expect(error(factura("21002.50", { motivo: "   " }))).toBe("IVA_IMPRESO_SIN_MOTIVO");
    const c = valor(factura("21002.50", { motivo: "así está el papel" }));
    expect(c.iva).toBe("21002.50");
    expect(c.creditoFiscalComputable).toBe("21000.00");
    expect(c.totalCalculado).toBe("121002.50");
    expect(c.totalCoincide).toBe(true);
    expect(c.motivoDeIvaImpreso).toBe("así está el papel");
    expect(c.importesPorAlicuota).toEqual([
      { alicuota: "21", neto: "100000.00", iva: "21002.50", ivaComputable: "21000.00" },
    ]);
  });

  it("dentro de la tolerancia no pide nada y guarda igual el impreso; menor computa solo lo impreso", () => {
    const arriba = valor(factura("21002.10"));
    expect([arriba.iva, arriba.creditoFiscalComputable]).toEqual(["21002.10", "21000.00"]);
    expect(arriba.motivoDeIvaImpreso).toBeUndefined();
    const abajo = valor(factura("20999.00", { motivo: "no hacía falta" }));
    expect([abajo.iva, abajo.creditoFiscalComputable]).toEqual(["20999.00", "20999.00"]);
    expect(abajo.motivoDeIvaImpreso).toBeUndefined();
  });

  it("sin impreso todo queda como siempre; una empresa que no computa no tiene crédito", () => {
    expect(valor(factura(null)).iva).toBe("21000.00");
    expect(
      valor(factura("21001", { condicionDeLaEmpresa: "MONOTRIBUTO" })).creditoFiscalComputable,
    ).toBe("0.00");
  });

  it("rechaza lo que no corresponde: otra alícuota, repetida, negativa o en un comprobante que no discrimina", () => {
    const con = (importes: { alicuota: string; importe: string }[]) =>
      error(factura(null, { ivaImpreso: { importes } }));
    expect(con([{ alicuota: "10.5", importe: "1" }])).toBe("IVA_IMPRESO_INVALIDO");
    expect(con([{ alicuota: "21", importe: "-1" }])).toBe("IVA_IMPRESO_INVALIDO");
    expect(
      con([
        { alicuota: "21", importe: "21000" },
        { alicuota: "21", importe: "21000" },
      ]),
    ).toBe("IVA_IMPRESO_INVALIDO");
    expect(
      error(
        factura("1", {
          tipo: "FACTURA_C",
          lineas: [{ cantidadFacturada: "1", precioNeto: "100000", alicuota: null }],
        }),
      ),
    ).toBe("IVA_IMPRESO_INVALIDO");
  });

  it("con el comprobante entero en IVA cero no pide ni guarda motivo, aunque venga uno", () => {
    for (const motivo of [undefined, "El papel no trae IVA"]) {
      const c = valor(factura("0", motivo === undefined ? {} : { motivo }));
      expect([c.iva, c.creditoFiscalComputable]).toEqual(["0.00", "0.00"]);
      expect(c.motivoDeIvaImpreso).toBeUndefined();
    }
  });
});

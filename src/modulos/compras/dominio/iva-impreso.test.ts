import { describe, expect, it } from "vitest";
import { calcularComprobante, type EntradaDeComprobante } from "./comprobante";
import {
  aplicarIvaImpreso,
  camposDeHuellaDelIvaImpreso,
  leerIvaImpreso,
  toleranciaDelIvaImpreso,
} from "./iva-impreso";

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

describe("lo que manda la pantalla como IVA impreso", () => {
  const uno = { alicuota: "21", importe: "21000" };

  it("sin dato o sin importes es «no se escribió»", () => {
    expect(leerIvaImpreso(undefined)).toBeNull();
    expect(leerIvaImpreso(null)).toBeNull();
    expect(leerIvaImpreso({ importes: [] })).toBeNull();
    expect(leerIvaImpreso({ importes: [], motivo: "sobra" })).toBeNull();
  });

  it("devuelve cada importe y el motivo, que ausente es nulo", () => {
    const dos = { alicuota: "10.5", importe: "1" };
    expect(leerIvaImpreso({ importes: [uno, dos] })).toStrictEqual({
      importes: [uno, dos],
      motivo: null,
    });
    expect(leerIvaImpreso({ importes: [uno], motivo: null })).toStrictEqual({
      importes: [uno],
      motivo: null,
    });
    expect(leerIvaImpreso({ importes: [uno], motivo: "así vino" })).toStrictEqual({
      importes: [uno],
      motivo: "así vino",
    });
  });

  it("admite ocho importes y ni uno más", () => {
    expect(leerIvaImpreso({ importes: Array.from({ length: 8 }, () => uno) })).toStrictEqual({
      importes: Array.from({ length: 8 }, () => uno),
      motivo: null,
    });
    expect(leerIvaImpreso({ importes: Array.from({ length: 9 }, () => uno) })).toBeUndefined();
  });

  it.each([
    ["un texto", "21"],
    ["un número", 21],
    ["una lista", []],
    ["una lista con los campos colgados", Object.assign([], { importes: [uno] })],
    ["un campo de más", { importes: [uno], otro: 1 }],
    ["sin importes", {}],
    ["los importes que no son lista", { importes: "x" }],
    ["el motivo como número", { importes: [uno], motivo: 7 }],
    ["un renglón nulo", { importes: [null] }],
    ["un renglón que es texto", { importes: ["x"] }],
    ["un renglón con un campo de más", { importes: [{ ...uno, otro: 1 }] }],
    ["sin alícuota", { importes: [{ importe: "1" }] }],
    ["sin importe", { importes: [{ alicuota: "21" }] }],
    ["la alícuota como número", { importes: [{ alicuota: 21, importe: "1" }] }],
    ["el importe como número", { importes: [{ alicuota: "21", importe: 1 }] }],
  ])("rechaza %s", (_caso, valor) => {
    expect(leerIvaImpreso(valor)).toBeUndefined();
  });

  it("la huella lleva cada importe y el motivo; sin dato no suma nada", () => {
    expect(camposDeHuellaDelIvaImpreso(null)).toStrictEqual([]);
    expect(camposDeHuellaDelIvaImpreso(undefined)).toStrictEqual([]);
    expect(camposDeHuellaDelIvaImpreso({ importes: [uno] })).toStrictEqual([
      'iva-impreso:[[["21","21000"]],null]',
    ]);
    expect(camposDeHuellaDelIvaImpreso({ importes: [uno], motivo: "m" })).toStrictEqual([
      'iva-impreso:[[["21","21000"]],"m"]',
    ]);
  });
});

describe("aplicar el IVA impreso sobre las sumas", () => {
  const SUMAS = new Map<string | null, { neto: bigint; iva: bigint }>([
    ["21", { neto: 100_000n, iva: 21_000n }],
    ["0", { neto: 5_000n, iva: 0n }],
    [null, { neto: 1_000n, iva: 0n }],
  ]);
  const TOPES: Record<string, bigint> = { "21": 21_000n };
  const tope = (a: string | null): bigint | null => TOPES[a ?? ""] ?? null;
  const aplicar = (alicuota: string, importe: string, motivo?: string) =>
    aplicarIvaImpreso({ importes: [{ alicuota, importe }], motivo }, SUMAS, tope);

  it("sin entrada no aplica nada", () => {
    for (const entrada of [null, undefined]) {
      expect(aplicarIvaImpreso(entrada, SUMAS, tope)).toStrictEqual({
        ok: true,
        valor: { porAlicuota: new Map(), motivo: null },
      });
    }
  });

  it("justo en la tolerancia no pide motivo, un centavo más sí, para arriba y para abajo", () => {
    for (const importe of ["211.00", "209.00"]) {
      expect(aplicar("21", importe)).toMatchObject({ ok: true, valor: { motivo: null } });
    }
    for (const importe of ["211.01", "208.99"]) {
      expect(aplicar("21", importe)).toStrictEqual({ ok: false, error: "IVA_IMPRESO_SIN_MOTIVO" });
    }
  });

  it("computa lo impreso hasta el tope", () => {
    const leido = (importe: string) => {
      const r = aplicar("21", importe);
      return r.ok ? r.valor.porAlicuota.get("21") : r.error;
    };
    expect(leido("209.50")).toStrictEqual({ iva: 20_950n, computable: 20_950n });
    expect(leido("210.00")).toStrictEqual({ iva: 21_000n, computable: 21_000n });
    expect(leido("210.50")).toStrictEqual({ iva: 21_050n, computable: 21_000n });
  });

  it("el cero impreso vale; lo ilegible y una alícuota sin tope se rechazan", () => {
    expect(aplicar("21", "0", "no lo trae")).toStrictEqual({
      ok: true,
      valor: { porAlicuota: new Map([["21", { iva: 0n, computable: 0n }]]), motivo: null },
    });
    const invalido = { ok: false, error: "IVA_IMPRESO_INVALIDO" };
    expect(aplicar("21", "x")).toStrictEqual(invalido);
    expect(aplicar("0", "0")).toStrictEqual(invalido);
  });

  it("el total para pedir motivo cuenta lo impreso y lo no escrito", () => {
    const dos = new Map([
      ["21", { neto: 100_000n, iva: 21_000n }],
      ["10.5", { neto: 10_000n, iva: 1_050n }],
    ]);
    const topes = (a: string): bigint => (a === "21" ? 21_000n : 1_050n);
    const cero = { importes: [{ alicuota: "21", importe: "0" }], motivo: "falta" };
    expect(aplicarIvaImpreso(cero, dos, topes)).toStrictEqual({
      ok: true,
      valor: { porAlicuota: new Map([["21", { iva: 0n, computable: 0n }]]), motivo: "falta" },
    });
  });
});

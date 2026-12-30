import { describe, expect, it } from "vitest";
import { diaCivilEnArgentina } from "../../../../primitivas/tiempo/instante-en-argentina";
import { FICHA_DE_TIPO_DE_COMPROBANTE } from "../comprobante";
import {
  alicuotasQueAparecen,
  armarElLibro,
  filasDeUnComprobante,
  mesDelComprobante,
  mesesDelLibro,
  ordenarElLibro,
  totalesDelLibro,
} from "./armar-libro";
import type { ComprobanteParaElLibro } from "./datos";

const base: ComprobanteParaElLibro = {
  id: "00000000-0000-4000-8000-000000000001",
  clase: "FACTURA",
  tipo: "FACTURA_A",
  puntoDeVenta: 4,
  numero: 123,
  fechaDelComprobante: "2026-10-15",
  fechaDeNegocio: "2026-10-16",
  periodo: null,
  naturaleza: "MERCADERIA",
  proveedorCuit: "30711111114",
  proveedorRazonSocial: "Proveedor SA",
  importesPorAlicuota: [{ alicuota: "21", neto: "1000.00", iva: "210.00" }],
  netoGravado: "1000.00",
  noGravado: "0.00",
  exento: "0.00",
  iva: "210.00",
  tributos: [],
  tributosTotal: "0.00",
  creditoFiscalComputable: "210.00",
  totalCalculado: "1210.00",
  estado: "REGISTRADO",
  anuladoEn: null,
  motivoDeAnulacion: null,
  confirmacion: null,
};
const con = (c: Partial<ComprobanteParaElLibro>): ComprobanteParaElLibro => ({ ...base, ...c });

const octubre = { mesDesde: "2026-10", mesHasta: "2026-10" };
const octubreANoviembre = { mesDesde: "2026-10", mesHasta: "2026-11" };

describe("mesesDelLibro", () => {
  it("cubre los meses completos entre las dos fechas", () => {
    expect(mesesDelLibro("2026-10-20", "2026-12-02")).toEqual({
      ok: true,
      valor: { mesDesde: "2026-10", mesHasta: "2026-12" },
    });
  });
  it("acepta doce meses justos y rechaza trece (aunque pasen de un año por días)", () => {
    expect(mesesDelLibro("2026-01-31", "2026-12-01").ok).toBe(true);
    expect(mesesDelLibro("2026-01-01", "2027-01-01")).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
  });
  it("rechaza un hasta anterior al desde", () => {
    expect(mesesDelLibro("2026-10-02", "2026-10-01")).toEqual({
      ok: false,
      error: "PERIODO_INVALIDO",
    });
  });
});

describe("mes del comprobante y de la anulación", () => {
  it("el período elegido manda; sin período, el mes de la fecha del comprobante; sin fecha, el de negocio", () => {
    expect(mesDelComprobante(con({ periodo: "2026-11-01" }))).toBe("2026-11");
    expect(mesDelComprobante(con({}))).toBe("2026-10");
    expect(mesDelComprobante(con({ fechaDelComprobante: null }))).toBe("2026-10");
    expect(
      mesDelComprobante(con({ fechaDelComprobante: null, fechaDeNegocio: "2026-12-03" })),
    ).toBe("2026-12");
  });
  it("el borde de mes se corta en hora de Argentina (UTC-3)", () => {
    // 23:30 del 30/11 en Argentina = 02:30 UTC del 01/12; 00:30 del 01/12 = 03:30 UTC.
    expect(diaCivilEnArgentina(new Date("2026-12-01T02:30:00Z"))).toBe("2026-11-30");
    expect(diaCivilEnArgentina(new Date("2026-12-01T03:30:00Z"))).toBe("2026-12-01");
  });
});

describe("filas de un comprobante", () => {
  it("una factura registrada es una fila en su mes, con el código de ARCA de su tipo", () => {
    const [fila, ...resto] = filasDeUnComprobante(con({}), octubre.mesDesde, octubre.mesHasta);
    expect(resto).toEqual([]);
    expect(fila).toMatchObject({
      tipoDeFila: "COMPROBANTE",
      mes: "2026-10",
      codigoDeArca: FICHA_DE_TIPO_DE_COMPROBANTE.FACTURA_A.codigo,
      total: "1210.00",
      creditoFiscalComputable: "210.00",
      anuladoEl: null,
      motivoDeAnulacion: null,
    });
  });
  it("fuera del rango no aporta filas", () => {
    expect(filasDeUnComprobante(con({}), "2026-11", "2026-11")).toEqual([]);
  });
  it("una nota de crédito sale en negativo en todos sus importes", () => {
    const [fila] = filasDeUnComprobante(
      con({ clase: "NOTA_DE_CREDITO", tipo: "NOTA_CREDITO_A" }),
      octubre.mesDesde,
      octubre.mesHasta,
    );
    expect(fila).toMatchObject({
      netoGravado: "-1000.00",
      iva: "-210.00",
      total: "-1210.00",
      creditoFiscalComputable: "-210.00",
    });
    expect(fila?.porAlicuota).toEqual([{ alicuota: "21", neto: "-1000.00", iva: "-210.00" }]);
  });
  it("una nota de débito suma: IVA y crédito en positivo, por columna de alícuota", () => {
    const [fila] = filasDeUnComprobante(
      con({ clase: "NOTA_DE_DEBITO", tipo: "NOTA_DEBITO_A" }),
      octubre.mesDesde,
      octubre.mesHasta,
    );
    expect(fila).toMatchObject({
      iva: "210.00",
      total: "1210.00",
      creditoFiscalComputable: "210.00",
    });
    expect(fila?.porAlicuota).toEqual([{ alicuota: "21", neto: "1000.00", iva: "210.00" }]);
  });
  it("la anulación de una nota de crédito con crédito suma cero con su original, en el mes de la anulación", () => {
    const nota = con({
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_A",
      estado: "ANULADO",
      anuladoEn: new Date("2026-11-10T15:00:00Z"),
    });
    const [original] = filasDeUnComprobante(nota, "2026-10", "2026-10");
    const [anulacion] = filasDeUnComprobante(nota, "2026-11", "2026-11");
    expect(original).toMatchObject({
      tipoDeFila: "COMPROBANTE",
      creditoFiscalComputable: "-210.00",
    });
    expect(anulacion).toMatchObject({
      tipoDeFila: "ANULACION",
      mes: "2026-11",
      iva: "210.00",
      creditoFiscalComputable: "210.00",
    });
    expect(anulacion?.porAlicuota).toEqual([{ alicuota: "21", neto: "1000.00", iva: "210.00" }]);
    const ambas = armarElLibro([nota], {
      desde: "2026-10-01",
      hasta: "2026-11-30",
      ...octubreANoviembre,
    });
    expect(ambas.totales).toMatchObject({
      iva: "0.00",
      creditoFiscalComputable: "0.00",
      total: "0.00",
    });
  });
  it("punto de venta, número y CUIT salen en cada fila, incluida la de anulación", () => {
    const anulada = con({ estado: "ANULADO", anuladoEn: new Date("2026-10-20T15:00:00Z") });
    const filas = filasDeUnComprobante(anulada, octubre.mesDesde, octubre.mesHasta);
    expect(filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "ANULACION"]);
    for (const f of filas) {
      expect(f).toMatchObject({ puntoDeVenta: 4, numero: 123, proveedorCuit: "30711111114" });
    }
  });
  it("un comprobante de octubre anulado en noviembre: octubre sigue igual y noviembre trae la fila inversa", () => {
    const anulada = con({
      estado: "ANULADO",
      anuladoEn: new Date("2026-11-10T15:00:00Z"),
      motivoDeAnulacion: "Duplicada",
    });
    const antes = filasDeUnComprobante(con({}), octubre.mesDesde, octubre.mesHasta);
    const enOctubre = filasDeUnComprobante(anulada, octubre.mesDesde, octubre.mesHasta);
    expect(enOctubre).toEqual(antes);
    const enNoviembre = filasDeUnComprobante(anulada, "2026-11", "2026-11");
    expect(enNoviembre).toHaveLength(1);
    expect(enNoviembre[0]).toMatchObject({
      tipoDeFila: "ANULACION",
      mes: "2026-11",
      total: "-1210.00",
      iva: "-210.00",
      anuladoEl: "2026-11-10",
      motivoDeAnulacion: "Duplicada",
    });
  });
  it("la anulación de una nota de crédito suma (signo contrario al de la nota)", () => {
    const filas = filasDeUnComprobante(
      con({
        clase: "NOTA_DE_CREDITO",
        tipo: "NOTA_CREDITO_A",
        estado: "ANULADO",
        anuladoEn: new Date("2026-10-20T15:00:00Z"),
      }),
      octubre.mesDesde,
      octubre.mesHasta,
    );
    expect(filas.map((f) => f.total)).toEqual(["-1210.00", "1210.00"]);
  });
  it("anulado el mismo mes: las dos filas y el neto del mes da cero", () => {
    const libro = armarElLibro(
      [con({ estado: "ANULADO", anuladoEn: new Date("2026-10-20T15:00:00Z") })],
      { desde: "2026-10-01", hasta: "2026-10-31", ...octubre },
    );
    expect(libro.filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "ANULACION"]);
    expect(libro.totales).toMatchObject({
      total: "0.00",
      iva: "0.00",
      netoGravado: "0.00",
      creditoFiscalComputable: "0.00",
    });
  });
  it("anulado a las 23:30 del último día entra al mes; a las 00:30 del siguiente, al otro", () => {
    const enNoviembre = con({ estado: "ANULADO", anuladoEn: new Date("2026-12-01T02:30:00Z") });
    const enDiciembre = con({ estado: "ANULADO", anuladoEn: new Date("2026-12-01T03:30:00Z") });
    expect(
      filasDeUnComprobante(enNoviembre, "2026-11", "2026-11").map((f) => f.tipoDeFila),
    ).toEqual(["ANULACION"]);
    expect(filasDeUnComprobante(enNoviembre, "2026-12", "2026-12")).toEqual([]);
    expect(
      filasDeUnComprobante(enDiciembre, "2026-12", "2026-12").map((f) => f.tipoDeFila),
    ).toEqual(["ANULACION"]);
  });
  it("un reemplazo: la anulación del viejo en su mes y el nuevo en el suyo, sin trato especial", () => {
    const viejo = con({
      id: "00000000-0000-4000-8000-0000000000a1",
      estado: "ANULADO",
      anuladoEn: new Date("2026-11-05T15:00:00Z"),
    });
    const nuevo = con({
      id: "00000000-0000-4000-8000-0000000000a2",
      fechaDelComprobante: "2026-11-05",
    });
    const libro = armarElLibro([viejo, nuevo], {
      desde: "2026-11-01",
      hasta: "2026-11-30",
      mesDesde: "2026-11",
      mesHasta: "2026-11",
    });
    expect(libro.filas.map((f) => [f.comprobanteId, f.tipoDeFila])).toEqual([
      [viejo.id, "ANULACION"],
      [nuevo.id, "COMPROBANTE"],
    ]);
  });
  it("un anulado sin instante de anulación es un dato roto: falla, no se inventa", () => {
    expect(() => filasDeUnComprobante(con({ estado: "ANULADO" }), "2026-10", "2026-10")).toThrow();
  });
  it("sin CUIT del proveedor la fila lo trae nulo (nunca se inventa)", () => {
    const [fila] = filasDeUnComprobante(con({ proveedorCuit: null }), "2026-10", "2026-10");
    expect(fila?.proveedorCuit).toBeNull();
  });
  it("las alícuotas salen en el orden del libro y los tributos del mismo tipo se suman", () => {
    const [fila] = filasDeUnComprobante(
      con({
        importesPorAlicuota: [
          { alicuota: "0", neto: "10.00", iva: "0.00" },
          { alicuota: "10.5", neto: "100.00", iva: "10.50" },
          { alicuota: "21", neto: "1000.00", iva: "210.00" },
          { alicuota: "EXENTO", neto: "5.00", iva: "0.00" },
        ],
        tributos: [
          { tipo: "PERCEPCION_IVA", importe: "1.10" },
          { tipo: "PERCEPCION_SIN_CLASIFICAR", importe: "2.00" },
          { tipo: "PERCEPCION_IVA", importe: "0.90" },
        ],
        tributosTotal: "4.00",
      }),
      "2026-10",
      "2026-10",
    );
    expect(fila?.porAlicuota.map((p) => p.alicuota)).toEqual(["21", "10.5", "0"]);
    // Lo sin clasificar va en la columna «Otro tributo» (SUPUESTO, DEC-COM-221).
    expect(fila?.tributos).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "2.00" },
      { tipo: "OTRO_TRIBUTO", importe: "2.00" },
    ]);
  });
  it("un importe de la base que no es un decimal de pesos falla en voz alta", () => {
    expect(() =>
      filasDeUnComprobante(con({ totalCalculado: "x" }), "2026-10", "2026-10"),
    ).toThrow();
  });
});

describe("el libro completo", () => {
  const nc = con({
    id: "00000000-0000-4000-8000-000000000002",
    clase: "NOTA_DE_CREDITO",
    tipo: "NOTA_CREDITO_A",
    numero: 5,
    importesPorAlicuota: [{ alicuota: "10.5", neto: "100.00", iva: "10.50" }],
    netoGravado: "100.00",
    iva: "10.50",
    creditoFiscalComputable: "10.50",
    totalCalculado: "110.50",
  });
  const gasto = con({
    id: "00000000-0000-4000-8000-000000000003",
    naturaleza: "GASTO",
    numero: 7,
    fechaDelComprobante: "2026-09-30",
    periodo: "2026-10-01",
  });
  const libro = armarElLibro([nc, base, gasto], {
    desde: "2026-10-01",
    hasta: "2026-10-31",
    ...octubre,
  });
  it("trae una fila por comprobante, ordenadas, y las alícuotas que aparecen", () => {
    expect(libro.filas).toHaveLength(3);
    expect(libro.alicuotas).toEqual(["21", "10.5"]);
    // El gasto con fecha de septiembre y período de octubre figura en octubre.
    expect(libro.filas.map((f) => f.naturaleza)).toContain("GASTO");
  });
  it("los totales son la suma exacta de las filas, con la nota de crédito restando", () => {
    expect(libro.totales).toMatchObject({
      netoGravado: "1900.00",
      iva: "409.50",
      total: "2309.50",
      creditoFiscalComputable: "409.50",
    });
    expect(libro.totales.porAlicuota).toEqual([
      { alicuota: "21", neto: "2000.00", iva: "420.00" },
      { alicuota: "10.5", neto: "-100.00", iva: "-10.50" },
    ]);
  });
  it("las columnas cierran con el total de cada comprobante (neto + no gravado + exento + IVA + tributos)", () => {
    for (const f of libro.filas) {
      const suma = [f.netoGravado, f.noGravado, f.exento, f.iva, f.tributosTotal]
        .map((t) => BigInt(t.replace(".", "")))
        .reduce((a, b) => a + b, 0n);
      expect(suma).toBe(BigInt(f.total.replace(".", "")));
    }
  });
  it("la suma por alícuota de una factura A coincide con su neto gravado y su IVA", () => {
    for (const f of libro.filas) {
      const neto = f.porAlicuota.reduce((a, p) => a + BigInt(p.neto.replace(".", "")), 0n);
      const iva = f.porAlicuota.reduce((a, p) => a + BigInt(p.iva.replace(".", "")), 0n);
      expect(neto).toBe(BigInt(f.netoGravado.replace(".", "")));
      expect(iva).toBe(BigInt(f.iva.replace(".", "")));
    }
  });
  it("factura A + nota de crédito A + nota de débito A de la misma alícuota: el crédito cierra con la columna IVA, exacto al centavo", () => {
    const nd = con({
      id: "00000000-0000-4000-8000-000000000004",
      clase: "NOTA_DE_DEBITO",
      tipo: "NOTA_DEBITO_A",
      numero: 9,
      importesPorAlicuota: [{ alicuota: "21", neto: "50.00", iva: "10.50" }],
      netoGravado: "50.00",
      iva: "10.50",
      creditoFiscalComputable: "10.50",
      totalCalculado: "60.50",
    });
    const nc21 = con({
      id: "00000000-0000-4000-8000-000000000005",
      clase: "NOTA_DE_CREDITO",
      tipo: "NOTA_CREDITO_A",
      numero: 8,
      importesPorAlicuota: [{ alicuota: "21", neto: "100.00", iva: "21.00" }],
      netoGravado: "100.00",
      iva: "21.00",
      creditoFiscalComputable: "21.00",
      totalCalculado: "121.00",
    });
    const l = armarElLibro([base, nc21, nd], {
      desde: "2026-10-01",
      hasta: "2026-10-31",
      ...octubre,
    });
    expect(l.totales.porAlicuota).toEqual([{ alicuota: "21", neto: "950.00", iva: "199.50" }]);
    expect(l.totales).toMatchObject({ iva: "199.50", creditoFiscalComputable: "199.50" });
  });
  it("un mes ya armado no cambia cuando después se anula una nota en otro mes", () => {
    const rango = { desde: "2026-10-01", hasta: "2026-10-31", ...octubre };
    const antes = armarElLibro([nc], rango);
    const despues = armarElLibro(
      [{ ...nc, estado: "ANULADO", anuladoEn: new Date("2026-11-10T15:00:00Z") }],
      rango,
    );
    expect(despues).toEqual(antes);
  });
  it("una factura C trae crédito fiscal computable cero (se lee lo guardado)", () => {
    const [fila] = filasDeUnComprobante(
      con({
        tipo: "FACTURA_C",
        importesPorAlicuota: [],
        iva: "0.00",
        creditoFiscalComputable: "0.00",
        totalCalculado: "1000.00",
      }),
      "2026-10",
      "2026-10",
    );
    expect(fila?.creditoFiscalComputable).toBe("0.00");
    expect(fila?.codigoDeArca).toBe(11);
  });
  it("el orden es estable: la anulación va después de su comprobante y repetir el armado da lo mismo", () => {
    const anulada = con({ estado: "ANULADO", anuladoEn: new Date("2026-10-20T15:00:00Z") });
    const rango = { desde: "2026-10-01", hasta: "2026-10-31", ...octubre };
    const a = armarElLibro([anulada, nc], rango);
    const b = armarElLibro([nc, anulada], rango);
    expect(a).toEqual(b);
    expect(a.filas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "ANULACION", "COMPROBANTE"]);
    expect(ordenarElLibro(a.filas)).toEqual(a.filas);
  });
  it("sin filas no hay alícuotas y los totales son cero", () => {
    expect(alicuotasQueAparecen([])).toEqual([]);
    expect(totalesDelLibro([], [], [])).toMatchObject({ total: "0.00", iva: "0.00" });
  });
  it("un rango de dos meses trae cada mes lo suyo", () => {
    const anulada = con({ estado: "ANULADO", anuladoEn: new Date("2026-11-10T15:00:00Z") });
    const l = armarElLibro([anulada], {
      desde: "2026-10-01",
      hasta: "2026-11-30",
      ...octubreANoviembre,
    });
    expect(l.filas.map((f) => [f.mes, f.tipoDeFila])).toEqual([
      ["2026-10", "COMPROBANTE"],
      ["2026-11", "ANULACION"],
    ]);
  });
});

describe("el crédito confirmado después", () => {
  const confirmada: ComprobanteParaElLibro = {
    ...base,
    creditoFiscalComputable: "0.00",
    confirmacion: {
      periodo: "2027-01-01",
      creditoFiscal: "210.00",
      // 31/12 a las 23:59 de Argentina ya es enero en UTC: el mes lo trae la base.
      confirmadoEn: new Date("2027-01-05T12:00:00Z"),
    },
  };
  const filas = (c: ComprobanteParaElLibro) => filasDeUnComprobante(c, "0000-01", "9999-12");

  it("es una fila en su mes, con el comprobante y solo el crédito", () => {
    const [propia, despues] = filas(confirmada);
    expect(propia).toMatchObject({ tipoDeFila: "COMPROBANTE", creditoFiscalComputable: "0.00" });
    expect(despues).toMatchObject({
      tipoDeFila: "CONFIRMACION",
      mes: "2027-01",
      numero: base.numero,
      creditoFiscalComputable: "210.00",
      confirmadoEl: "2027-01-05",
      netoGravado: "0.00",
      iva: "0.00",
      total: "0.00",
      porAlicuota: [],
      tributos: [],
    });
  });

  it("anular la factura confirmada saca su crédito: la suma del libro da cero", () => {
    const todas = filas({
      ...confirmada,
      estado: "ANULADO",
      anuladoEn: new Date("2027-02-10T12:00:00Z"),
      motivoDeAnulacion: "error",
    });
    expect(todas.map((f) => f.tipoDeFila)).toEqual(["COMPROBANTE", "CONFIRMACION", "ANULACION"]);
    expect(totalesDelLibro(todas, [], []).creditoFiscalComputable).toBe("0.00");
    expect(todas[2]?.creditoFiscalComputable).toBe("-210.00");
  });

  it("una nota de crédito confirmada resta, y sin crédito no hay fila", () => {
    const [, nc] = filas({ ...confirmada, clase: "NOTA_DE_CREDITO" });
    expect(nc?.creditoFiscalComputable).toBe("-210.00");
    const sinCredito = filas({
      ...confirmada,
      confirmacion: { ...confirmada.confirmacion!, creditoFiscal: "0.00" },
    });
    expect(sinCredito).toHaveLength(1);
  });
});

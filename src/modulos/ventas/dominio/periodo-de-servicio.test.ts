import { describe, expect, it } from "vitest";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  exigirSinMezcla,
  FORMA_DEL_ENCUADRE,
  marcaDeServicioDesdeTexto,
  periodoDeLaFactura,
  type MarcaDeServicio,
  type RenglonConPeriodo,
} from "./periodo-de-servicio";

const dia = (texto: string): FechaCivil => {
  const f = fechaCivilDesdeTexto(texto);
  if (!f.ok) throw new Error(`fecha de prueba inválida: ${texto}`);
  return f.valor;
};
const marca = (desde: string, hasta: string, encuadre = "HOSPEDAJE"): MarcaDeServicio => ({
  periodo: { desde: dia(desde), hasta: dia(hasta) },
  encuadre,
});
const renglon = (desde: string, hasta: string, encuadre = "HOSPEDAJE"): RenglonConPeriodo => ({
  periodo: { desde: dia(desde), hasta: dia(hasta) },
  encuadre,
});
const SIN_MARCA: RenglonConPeriodo = { periodo: null, encuadre: null };

describe("marcaDeServicioDesdeTexto (período y encuadre del renglón)", () => {
  it("acepta un período y un encuadre con la forma permitida", () => {
    const r = marcaDeServicioDesdeTexto({
      desde: "2026-12-10",
      hasta: "2026-12-13",
      encuadre: "HOSPEDAJE",
    });
    expect(r).toEqual({ ok: true, valor: marca("2026-12-10", "2026-12-13") });
  });

  it("un período de un solo día (desde = hasta) es válido", () => {
    expect(
      marcaDeServicioDesdeTexto({ desde: "2026-12-10", hasta: "2026-12-10", encuadre: "LOCACION" })
        .ok,
    ).toBe(true);
  });

  it("los bordes del rango de la base entran; un día afuera no", () => {
    expect(
      marcaDeServicioDesdeTexto({ desde: "2000-01-01", hasta: "2200-12-31", encuadre: "X" }).ok,
    ).toBe(true);
    for (const [desde, hasta] of [
      ["1999-12-31", "2000-01-02"],
      ["2200-12-30", "2201-01-01"],
    ] as const) {
      expect(marcaDeServicioDesdeTexto({ desde, hasta, encuadre: "X" })).toEqual({
        ok: false,
        error: "PERIODO_INVALIDO",
      });
    }
  });

  it("rechaza desde > hasta, fechas imposibles y textos que no son fecha civil", () => {
    for (const [desde, hasta] of [
      ["2026-12-13", "2026-12-10"],
      ["2026-02-30", "2026-03-02"],
      ["2026-12-10", "2026-02-30"],
      ["2025-02-29", "2025-03-01"],
      ["2026-13-01", "2026-13-02"],
      ["2026-12-10T00:00:00Z", "2026-12-13"],
      ["10/12/2026", "13/12/2026"],
      ["", ""],
      [" 2026-12-10", "2026-12-13"],
    ] as const) {
      expect(marcaDeServicioDesdeTexto({ desde, hasta, encuadre: "HOSPEDAJE" })).toEqual({
        ok: false,
        error: "PERIODO_INVALIDO",
      });
    }
  });

  it("el 29/02 de un año bisiesto es una fecha real", () => {
    expect(
      marcaDeServicioDesdeTexto({ desde: "2028-02-29", hasta: "2028-03-01", encuadre: "X" }).ok,
    ).toBe(true);
  });

  it("rechaza un encuadre fuera de la lista de permitidos (forma ^[A-Z_]{1,20}$)", () => {
    for (const encuadre of [
      "",
      "hospedaje",
      "HOSPEDAJE ",
      "HOSPEDAJE\n",
      "HOSPEDAJE1",
      "A".repeat(21),
      "<B>",
      "HOSPÉDAJE",
    ]) {
      expect(
        marcaDeServicioDesdeTexto({ desde: "2026-12-10", hasta: "2026-12-13", encuadre }),
      ).toEqual({
        ok: false,
        error: "ENCUADRE_INVALIDO",
      });
    }
    expect(FORMA_DEL_ENCUADRE.test("A".repeat(20))).toBe(true);
    expect(FORMA_DEL_ENCUADRE.test("TIPO_DE_ALQUILER")).toBe(true);
  });
});

describe("exigirSinMezcla (un ticket no mezcla con y sin período ni encuadres)", () => {
  it("un ticket vacío admite cualquier renglón", () => {
    expect(exigirSinMezcla([], null).ok).toBe(true);
    expect(exigirSinMezcla([], marca("2026-12-10", "2026-12-13")).ok).toBe(true);
  });

  it("renglones de siempre con uno de siempre, y de un mismo encuadre entre sí, entran", () => {
    expect(exigirSinMezcla([{ encuadre: null }, { encuadre: null }], null).ok).toBe(true);
    expect(exigirSinMezcla([{ encuadre: "HOSPEDAJE" }], marca("2026-12-13", "2026-12-15")).ok).toBe(
      true,
    );
  });

  it("con y sin período se rechaza, en los dos sentidos", () => {
    const error = { ok: false, error: "TICKET_MIXTO_CON_PERIODO" } as const;
    expect(exigirSinMezcla([{ encuadre: "HOSPEDAJE" }], null)).toEqual(error);
    expect(exigirSinMezcla([{ encuadre: null }], marca("2026-12-10", "2026-12-13"))).toEqual(error);
  });

  it("encuadres distintos se rechazan (un ticket por encuadre)", () => {
    expect(
      exigirSinMezcla([{ encuadre: "HOSPEDAJE" }], marca("2026-12-10", "2026-12-13", "LOCACION")),
    ).toEqual({ ok: false, error: "TICKET_MIXTO_CON_PERIODO" });
  });

  it("alcanza con que uno de los renglones vigentes difiera", () => {
    expect(
      exigirSinMezcla(
        [{ encuadre: "HOSPEDAJE" }, { encuadre: "HOSPEDAJE" }, { encuadre: null }],
        marca("2026-12-10", "2026-12-13"),
      ),
    ).toEqual({ ok: false, error: "TICKET_MIXTO_CON_PERIODO" });
  });
});

describe("periodoDeLaFactura (mínimo y máximo; el mixto no se factura)", () => {
  it("sin renglones, o sin ninguno con período, no hay período: la factura de siempre", () => {
    expect(periodoDeLaFactura([])).toEqual({ ok: true, valor: null });
    expect(periodoDeLaFactura([SIN_MARCA, SIN_MARCA])).toEqual({ ok: true, valor: null });
  });

  it("un renglón con período: ese período y su encuadre", () => {
    expect(periodoDeLaFactura([renglon("2026-12-10", "2026-12-13")])).toEqual({
      ok: true,
      valor: { desde: "2026-12-10", hasta: "2026-12-13", encuadre: "HOSPEDAJE" },
    });
  });

  it("un día solo (desde = hasta)", () => {
    expect(periodoDeLaFactura([renglon("2026-12-10", "2026-12-10")])).toEqual({
      ok: true,
      valor: { desde: "2026-12-10", hasta: "2026-12-10", encuadre: "HOSPEDAJE" },
    });
  });

  it("una estadía partida: el menor desde y el mayor hasta, sin importar el orden", () => {
    const tramos = [
      renglon("2026-12-13", "2026-12-15"),
      renglon("2026-12-10", "2026-12-13"),
      renglon("2026-12-15", "2026-12-20"),
    ];
    for (const orden of [tramos, [...tramos].reverse(), [tramos[1]!, tramos[2]!, tramos[0]!]]) {
      expect(periodoDeLaFactura(orden)).toEqual({
        ok: true,
        valor: { desde: "2026-12-10", hasta: "2026-12-20", encuadre: "HOSPEDAJE" },
      });
    }
  });

  it("el mínimo y el máximo se calculan por separado (un tramo contenido en otro)", () => {
    expect(
      periodoDeLaFactura([
        renglon("2026-12-01", "2026-12-31"),
        renglon("2026-12-10", "2026-12-12"),
      ]),
    ).toEqual({
      ok: true,
      valor: { desde: "2026-12-01", hasta: "2026-12-31", encuadre: "HOSPEDAJE" },
    });
  });

  it("con y sin período: TICKET_MIXTO_CON_PERIODO, nunca productos por las dudas", () => {
    const error = { ok: false, error: "TICKET_MIXTO_CON_PERIODO" } as const;
    expect(periodoDeLaFactura([renglon("2026-12-10", "2026-12-13"), SIN_MARCA])).toEqual(error);
    expect(periodoDeLaFactura([SIN_MARCA, renglon("2026-12-10", "2026-12-13")])).toEqual(error);
  });

  it("encuadres distintos: TICKET_MIXTO_CON_PERIODO", () => {
    expect(
      periodoDeLaFactura([
        renglon("2026-12-10", "2026-12-13"),
        renglon("2026-12-13", "2026-12-15", "LOCACION"),
      ]),
    ).toEqual({ ok: false, error: "TICKET_MIXTO_CON_PERIODO" });
  });

  it("un renglón con período pero sin encuadre (que la base no deja existir) tampoco se factura", () => {
    expect(
      periodoDeLaFactura([
        { periodo: { desde: dia("2026-12-10"), hasta: dia("2026-12-13") }, encuadre: null },
      ]),
    ).toEqual({ ok: false, error: "TICKET_MIXTO_CON_PERIODO" });
  });
});

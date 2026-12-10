import { describe, expect, it } from "vitest";
import { laFamiliaTieneUnSoloPrecio, type PrecioDeMiembro } from "./precio-unico-de-la-familia";

const ars = (monto: string): PrecioDeMiembro => ({
  importe: { moneda: "ARS", monto },
  desde: false,
  medida: null,
});

describe("laFamiliaTieneUnSoloPrecio (FAM-2d)", () => {
  it("todos al mismo importe exacto: sí", () => {
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00"), ars("2000.00"), ars("2000.00")])).toBe(true);
  });

  it("un solo producto con otro precio, aunque sea por un centavo: no", () => {
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00"), ars("2000.00"), ars("2000.01")])).toBe(
      false,
    );
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00"), ars("1999.99")])).toBe(false);
  });

  it("se compara como decimal exacto: importes enormes que un float confundiría se distinguen", () => {
    expect(
      laFamiliaTieneUnSoloPrecio([ars("9007199254740993.00"), ars("9007199254740992.00")]),
    ).toBe(false);
    expect(
      laFamiliaTieneUnSoloPrecio([ars("9007199254740993.00"), ars("9007199254740993.00")]),
    ).toBe(true);
  });

  it("moneda distinta con el mismo monto: no", () => {
    expect(
      laFamiliaTieneUnSoloPrecio([
        ars("2000.00"),
        { ...ars("2000.00"), importe: { moneda: "USD", monto: "2000.00" } },
      ]),
    ).toBe(false);
  });

  it("un miembro «desde» o con medida no tiene precio único", () => {
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00"), { ...ars("2000.00"), desde: true }])).toBe(
      false,
    );
    expect(
      laFamiliaTieneUnSoloPrecio([ars("2000.00"), { ...ars("2000.00"), medida: "Grande" }]),
    ).toBe(false);
  });

  it("menos de dos miembros: no", () => {
    expect(laFamiliaTieneUnSoloPrecio([])).toBe(false);
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00")])).toBe(false);
  });

  it("un importe ilegible no agrupa por precio (ante la duda se muestra cada precio)", () => {
    expect(laFamiliaTieneUnSoloPrecio([ars("2000.00"), ars("no es un importe")])).toBe(false);
    expect(
      laFamiliaTieneUnSoloPrecio([
        ars("2000.00"),
        { ...ars("2000.00"), importe: { moneda: "XXX", monto: "2000.00" } },
      ]),
    ).toBe(false);
  });

  it("el orden de los miembros no cambia el resultado", () => {
    const a = [ars("10.00"), ars("10.00"), ars("11.00")];
    expect(laFamiliaTieneUnSoloPrecio(a)).toBe(laFamiliaTieneUnSoloPrecio([...a].reverse()));
  });
});

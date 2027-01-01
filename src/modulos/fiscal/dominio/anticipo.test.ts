import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import {
  descontarAnticipos,
  descripcionDePenalidad,
  descripcionDeSena,
  type AnticipoDisponible,
} from "./anticipo";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { CodigoDeAlicuota } from "./alicuota";

const renglon = (cantidad: string, precio: string, alicuota: CodigoDeAlicuota | null = "21") => ({
  cantidad: cantidadDesdeTexto(cantidad),
  precioUnitario: precioUnitarioDesdeTexto(precio),
  alicuota,
});
const anticipo = (
  id: string,
  disponible: string,
  alicuota: CodigoDeAlicuota | null = "21",
): AnticipoDisponible => ({ id, alicuota, disponible: importeDesdeTexto(ARS, disponible) });

const aplicar = (renglones: ReturnType<typeof renglon>[], anticipos: AnticipoDisponible[]) => {
  const r = descontarAnticipos(renglones, anticipos);
  if (!r.ok) throw new Error(r.error);
  return {
    total: importeATexto(r.valor.total),
    descuentos: r.valor.descuentos.map((d) => [d.id, d.posicion, importeATexto(d.importe)]),
    renglones: r.valor.renglones,
  };
};

describe("descontar un anticipo ya facturado", () => {
  it("sin anticipos no cambia nada", () => {
    const filas = [renglon("2", "1000")];
    const r = aplicar(filas, []);
    expect(r).toEqual({ total: "2000.00", descuentos: [], renglones: filas });
  });

  it("descuenta hasta donde alcanza, renglón por renglón, y lo que sobra del anticipo no se usa", () => {
    const r = aplicar([renglon("2", "1000"), renglon("1", "500")], [anticipo("a", "2200.00")]);
    expect(r.total).toBe("300.00");
    expect(r.descuentos).toEqual([
      ["a", 1, "2000.00"],
      ["a", 2, "200.00"],
    ]);
  });

  it("un precio que no divide exacto queda al centavo (tres noches, un centavo descontado)", () => {
    const r = aplicar([renglon("3", "1000")], [anticipo("a", "0.01")]);
    expect(r.total).toBe("2999.99");
    expect(r.descuentos).toEqual([["a", 1, "0.01"]]);
  });

  it("varios anticipos van en orden, cada uno con su registro", () => {
    const r = aplicar([renglon("1", "1000")], [anticipo("a", "300.00"), anticipo("b", "900.00")]);
    expect(r.total).toBe("0.00");
    expect(r.descuentos).toEqual([
      ["a", 1, "300.00"],
      ["b", 1, "700.00"],
    ]);
  });

  it("solo sobre renglones de su alícuota; sin renglón de esa alícuota queda entero disponible", () => {
    const filas = [renglon("1", "1000", "10.5"), renglon("1", "400", "21")];
    expect(aplicar(filas, [anticipo("a", "900.00")]).descuentos).toEqual([["a", 2, "400.00"]]);
    expect(aplicar(filas, [anticipo("a", "900.00", "27")]).total).toBe("1400.00");
  });

  it("sin alícuota (letra C) descuenta de cualquiera", () => {
    const r = aplicar([renglon("1", "1000", "21")], [anticipo("a", "100.00", null)]);
    expect(r.total).toBe("900.00");
  });
});

describe("descontar un anticipo: bordes", () => {
  it("el precio que queda se redondea a 6 decimales con la mitad para arriba", () => {
    const r = aplicar([renglon("3", "1000")], [anticipo("a", "0.01")]);
    expect(r.renglones.map((x) => precioUnitarioATexto(x.precioUnitario))).toStrictEqual([
      "999.996667",
    ]);
  });

  it("un anticipo sin saldo no deja ningún descuento y los renglones son los mismos", () => {
    const filas = [renglon("1", "1000")];
    const r = aplicar(filas, [anticipo("a", "0.00")]);
    expect(r.descuentos).toStrictEqual([]);
    expect(r.total).toBe("1000.00");
    expect(r.renglones).toBe(filas);
  });

  it("un renglón ya cubierto (o en cero) no recibe un descuento de cero", () => {
    const filas = [renglon("1", "0"), renglon("1", "1000"), renglon("1", "500")];
    const r = aplicar(filas, [anticipo("a", "1000.00"), anticipo("b", "1000.00")]);
    expect(r.descuentos).toStrictEqual([
      ["a", 2, "1000.00"],
      ["b", 3, "500.00"],
    ]);
    expect(r.total).toBe("0.00");
  });

  it("el renglón que no se toca queda tal cual estaba", () => {
    const filas = [renglon("1", "1000"), renglon("1", "500", "10.5")];
    const r = aplicar(filas, [anticipo("a", "100.00")]);
    expect(r.renglones[1]).toBe(filas[1]);
    expect(r.renglones[0]).not.toBe(filas[0]);
  });

  it("un total fuera de rango se devuelve como error", () => {
    expect(
      descontarAnticipos([renglon("99999999999", "999999999999")], [anticipo("a", "1.00")]),
    ).toStrictEqual({ ok: false, error: "TOTAL_FUERA_DE_RANGO" });
  });

  it("si lo que queda no se puede escribir con un precio por unidad, no se arma", () => {
    // 30.000 unidades menos un centavo: a 6 decimales el precio vuelve a dar el total entero.
    const filas = [renglon("1", "5", "10.5"), renglon("30000", "1000")];
    expect(descontarAnticipos(filas, [anticipo("a", "0.01")])).toStrictEqual({
      ok: false,
      error: "ANTICIPO_NO_REPRESENTABLE",
    });
  });

  it("los textos de la seña y de la penalidad, completos", () => {
    const desde = "2026-12-24" as FechaCivil;
    const hasta = "2026-12-26" as FechaCivil;
    expect(descripcionDeSena(desde, hasta)).toBe("Seña de la estadía del 24/12 al 26/12/2026");
    expect(descripcionDePenalidad(desde, hasta)).toBe(
      "Penalidad por cancelación de la estadía del 24/12 al 26/12/2026",
    );
  });
});

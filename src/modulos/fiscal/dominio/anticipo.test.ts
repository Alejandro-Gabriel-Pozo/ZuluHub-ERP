import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { descontarAnticipos, type AnticipoDisponible } from "./anticipo";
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

import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { insumoSinCobertura } from "./cobertura-de-venta";
import type { ComponenteVigente, ProductoParaExplotar } from "../dominio/explosion";

/** La regla de «este insumo no tiene de dónde descontar» (DEC-STK-026): la misma que decide el aviso `INSUMO_SIN_ARTICULO` al vender. */
const componente: ComponenteVigente = {
  articuloId: "a1",
  cantidad: cantidadDesdeTexto("1"),
  unidadId: "UNIDAD",
  unidadDeStockId: "UNIDAD",
};
const insumo = (cambios: Partial<ProductoParaExplotar> = {}): ProductoParaExplotar => ({
  claseDeUso: "ELABORADO",
  unidadBaseId: "UNIDAD",
  articulo: null,
  composicion: null,
  ...cambios,
});
const receta = (
  componentes: readonly ComponenteVigente[],
): ProductoParaExplotar["composicion"] => ({
  composicionId: "c1",
  rinde: cantidadDesdeTexto("1"),
  componentes,
});

describe("insumoSinCobertura", () => {
  it("sin artículo y sin receta no tiene cobertura", () => {
    expect(insumoSinCobertura(insumo())).toBe(true);
  });

  it("con artículo activo tiene cobertura", () => {
    expect(
      insumoSinCobertura(
        insumo({ articulo: { articuloId: "a1", unidadDeStockId: "UNIDAD", activo: true } }),
      ),
    ).toBe(false);
  });

  it("con un artículo INACTIVO y sin receta no tiene cobertura (no descuenta)", () => {
    expect(
      insumoSinCobertura(
        insumo({ articulo: { articuloId: "a1", unidadDeStockId: "UNIDAD", activo: false } }),
      ),
    ).toBe(true);
  });

  it("con receta vigente con ingredientes tiene cobertura; con una receta vacía (retirada), no", () => {
    expect(insumoSinCobertura(insumo({ composicion: receta([componente]) }))).toBe(false);
    expect(insumoSinCobertura(insumo({ composicion: receta([]) }))).toBe(true);
  });

  it("con un artículo inactivo pero con receta tiene cobertura (descuenta por la receta, DEC-STK-024)", () => {
    expect(
      insumoSinCobertura(
        insumo({
          articulo: { articuloId: "a1", unidadDeStockId: "UNIDAD", activo: false },
          composicion: receta([componente]),
        }),
      ),
    ).toBe(false);
  });
});

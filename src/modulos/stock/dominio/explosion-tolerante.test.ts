import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { explotarConsumo, type EntradaDeExplosion, type LineaVendida } from "./explosion";
import { explotarLoQueSePueda } from "./explosion-tolerante";

const cantidad = (t: string) => cantidadDesdeTexto(t);

const articulo = { articuloId: "a-queso", unidadDeStockId: "KILOGRAMO", activo: true } as const;
const sal = { articuloId: "a-sal", unidadDeStockId: "UNIDAD", activo: true } as const;

const productos: EntradaDeExplosion["productos"] = new Map([
  ["queso", { claseDeUso: "REVENTA", unidadBaseId: "KILOGRAMO", articulo, composicion: null }],
]);
const linea = (extra: Partial<LineaVendida> = {}): LineaVendida => ({
  posicion: 1,
  productoId: "queso",
  cantidad: cantidad("1"),
  unidadDeVentaId: "KILOGRAMO",
  variante: null,
  opciones: [],
  ...extra,
});
const entrada = (lineas: readonly LineaVendida[]): EntradaDeExplosion => ({
  lineas,
  productos,
  articulosDeInsumos: new Map([["sal", sal]]),
});

describe("explotar lo que se pueda (avisa y cobra)", () => {
  it("sin errores es exactamente la misma cuenta que explotarConsumo", () => {
    const e = entrada([linea(), linea({ posicion: 2, cantidad: cantidad("0.5") })]);
    const r = explotarLoQueSePueda(e);
    const directa = explotarConsumo(e);
    expect(r.ok && directa.ok && r.valor).toEqual({
      explosion: directa.ok ? directa.valor : null,
      sinDescontar: [],
    });
  });

  it("una línea con la receta mal cargada queda anotada y las demás descuentan", () => {
    const r = explotarLoQueSePueda(
      entrada([linea({ unidadDeVentaId: "LITRO" }), linea({ posicion: 2 })]),
    );
    expect(r.ok && r.valor.sinDescontar).toEqual([
      { productoId: "queso", cantidad: "1.0000", motivo: "DIMENSION_DISTINTA" },
    ]);
    expect(r.ok && r.valor.explosion.renglones).toHaveLength(1);
  });

  it("vendida por peso, la opción que consume queda anotada con su insumo y el plato descuenta", () => {
    const r = explotarLoQueSePueda(
      entrada([
        linea({
          opciones: [
            {
              versionDeOpcionId: "o",
              consumos: [{ insumoId: "sal", cantidad: cantidad("1"), escalaConTamano: false }],
            },
          ],
        }),
      ]),
    );
    expect(r.ok && r.valor.sinDescontar).toEqual([
      { productoId: "sal", cantidad: "1.0000", motivo: "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO" },
    ]);
    expect(r.ok && r.valor.explosion.renglones.map((x) => x.articuloId)).toEqual(["a-queso"]);
  });

  it("un producto que no existe o una cantidad imposible siguen siendo error: no es del negocio", () => {
    expect(explotarLoQueSePueda(entrada([linea({ productoId: "no-esta" })]))).toEqual({
      ok: false,
      error: { codigo: "PRODUCTO_DESCONOCIDO", posicion: 1 },
    });
    expect(explotarLoQueSePueda(entrada([linea({ cantidad: cantidad("0") })]))).toEqual({
      ok: false,
      error: { codigo: "CANTIDAD_INVALIDA", posicion: 1 },
    });
  });
});

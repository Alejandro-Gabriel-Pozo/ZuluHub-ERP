import { cantidadATexto } from "../../../primitivas/cantidad/cantidad";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  explotarConsumo,
  type EntradaDeExplosion,
  type ErrorDeExplosion,
  type Explosion,
  type LineaVendida,
} from "./explosion";

/**
 * «Avisa y cobra» (dueño, 29/12/2026): una receta mal cargada, o una opción con consumo vendida por peso, no frena la venta. Lo que se puede descontar se descuenta con la MISMA cuenta de
 * `explotarConsumo` (una sola regla) y lo que no, se devuelve con su producto, cantidad y motivo para dejar constancia. Solo se toleran los errores de la receta: un producto que no existe o una
 * cantidad imposible siguen siendo error (no son del negocio). Pura.
 */

export const MOTIVOS_SIN_DESCONTAR = [
  "SIN_DEPOSITO_DE_VENTA",
  "DIMENSION_DISTINTA",
  "CONVERSION_NO_EXACTA",
  "RECETA_DEMASIADO_ANIDADA",
  "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO",
] as const;
export type MotivoSinDescontar = (typeof MOTIVOS_SIN_DESCONTAR)[number];

export type SinDescontar = Readonly<{
  /** El plato o producto vendido; con `OPCION_CON_CONSUMO_EN_VENTA_POR_PESO`, el insumo de la opción. */
  productoId: string;
  /** Lo vendido, en la unidad de venta de la línea. */
  cantidad: string;
  motivo: MotivoSinDescontar;
  /** Qué renglón del ticket es (lo pone quien vende): sin él, lo anotado no se puede recalcular. */
  renglon?: string | undefined;
  /** Lo vendido tal como está sellado, para volver a calcularlo con la receta vigente. */
  venta?: VentaDelRenglon | undefined;
}>;

export type VentaDelRenglon = Readonly<{
  /** El producto vendido (distinto del `productoId` del pendiente cuando lo que no se descontó es un insumo de una opción). */
  productoId: string;
  unidadDeVentaId: string;
  varianteVersionDeOpcionId: string | null;
  opciones: readonly string[];
}>;

const DE_LA_RECETA: ReadonlySet<ErrorDeExplosion["codigo"]> = new Set([
  "DIMENSION_DISTINTA",
  "CONVERSION_NO_EXACTA",
  "RECETA_DEMASIADO_ANIDADA",
]);

const sinDescontar = (
  linea: LineaVendida,
  productoId: string,
  motivo: MotivoSinDescontar,
): SinDescontar => ({
  productoId,
  cantidad: cantidadATexto(linea.cantidad),
  motivo,
  ...(linea.renglon === undefined
    ? {}
    : {
        renglon: linea.renglon,
        venta: {
          productoId: linea.productoId,
          unidadDeVentaId: linea.unidadDeVentaId,
          varianteVersionDeOpcionId: linea.variante?.versionDeOpcionId ?? null,
          opciones: linea.opciones.map((o) => o.versionDeOpcionId),
        },
      }),
});

export function explotarLoQueSePueda(
  entrada: EntradaDeExplosion,
): Resultado<
  Readonly<{ explosion: Explosion; sinDescontar: readonly SinDescontar[] }>,
  ErrorDeExplosion
> {
  const lineas: LineaVendida[] = [];
  const afuera: SinDescontar[] = [];
  for (const original of entrada.lineas) {
    let linea = original;
    let prueba = explotarConsumo({ ...entrada, lineas: [linea] });
    // Vendida por peso o volumen, lo que consume la opción no está definido: se descuenta el plato y la opción queda anotada.
    if (!prueba.ok && prueba.error.codigo === "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO") {
      for (const opcion of linea.opciones)
        for (const consumo of opcion.consumos)
          afuera.push(
            sinDescontar(linea, consumo.insumoId, "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO"),
          );
      linea = { ...linea, opciones: [] };
      prueba = explotarConsumo({ ...entrada, lineas: [linea] });
    }
    if (prueba.ok) {
      lineas.push(linea);
      continue;
    }
    if (!DE_LA_RECETA.has(prueba.error.codigo)) return err(prueba.error);
    afuera.push(sinDescontar(linea, linea.productoId, prueba.error.codigo as MotivoSinDescontar));
  }
  const explosion = explotarConsumo({ ...entrada, lineas });
  if (!explosion.ok) return explosion;
  return ok({ explosion: explosion.valor, sinDescontar: afuera });
}

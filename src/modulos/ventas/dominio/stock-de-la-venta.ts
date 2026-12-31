import { cantidadATexto, cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * LO QUE VENTAS LE DICE A STOCK DE UNA VENTA (E5-T12; E4 §3.10). Funciones puras: de las líneas selladas del ticket arman los renglones del puerto
 * de stock y el motivo con que se devuelve la salida. Lo que stock hace con ellos (explotar el consumo, el factor de tamaño) no se repite acá.
 */

/** Una línea del ticket tal como está sellada (cantidad y versiones de lo vendido; nada de lo que el catálogo cambie después). */
export type LineaParaStock = Readonly<{
  /** La línea de la cuenta. */
  id: string;
  /** En un combo, qué unidad sellada es; una línea común no lo trae. */
  unidad?: number | undefined;
  posicion: number;
  productoId: string;
  cantidad: string;
  unidadDeVenta: string;
  varianteOpcionId: string | null;
  varianteVersionDeOpcionId: string | null;
  opciones: readonly Readonly<{ versionDeOpcionId: string }>[];
}>;

export type RenglonDeSalidaDeStock = Readonly<{
  /** `<línea de la cuenta>:<unidad>`: identifica lo que no se pueda descontar. */
  renglon: string;
  posicion: number;
  productoId: string;
  cantidad: string;
  unidadDeVentaId: string;
  varianteVersionDeOpcionId?: string | undefined;
  opciones: readonly Readonly<{ versionDeOpcionId: string }>[];
}>;

/** Una unidad sellada de un combo, con lo que stock necesita para explotarla (0181). */
export type UnidadDeConjuntoParaStock = Readonly<{
  productoId: string;
  varianteOpcionId: string | null;
  varianteVersionDeOpcionId: string | null;
  opciones: readonly Readonly<{ versionDeOpcionId: string }>[];
}>;

/** Las unidades selladas de una línea de combo como las necesita stock (`undefined` si la línea no es de un combo). */
export function unidadesParaStock(
  sellos:
    | Readonly<{
        unidades: readonly Readonly<{
          productoId: string;
          variante: Readonly<{ opcionId: string; versionDeOpcionId: string }> | null;
          opciones: readonly Readonly<{ versionDeOpcionId: string }>[];
        }>[];
      }>
    | undefined,
): UnidadDeConjuntoParaStock[] | undefined {
  return sellos?.unidades.map((u) => ({
    productoId: u.productoId,
    varianteOpcionId: u.variante?.opcionId ?? null,
    varianteVersionDeOpcionId: u.variante?.versionDeOpcionId ?? null,
    opciones: u.opciones,
  }));
}

/**
 * La línea tal como la ve stock (E8 §3.5): una línea común es ella misma; la de un combo es UNA por unidad sellada (cantidad 1 en `UNIDAD`, con la medida y las
 * opciones selladas), todas con la posición del combo hasta que `conPosicionesUnicas` las numere. El combo nunca va como renglón (no tiene receta ni artículo).
 * Previene: descontar el combo en vez de lo que se eligió, o no descontar la gaseosa elegida.
 */
export function lineasParaStockDe(
  linea: LineaParaStock,
  unidades: readonly UnidadDeConjuntoParaStock[] | undefined,
): LineaParaStock[] {
  if (unidades === undefined) return [linea];
  return unidades.map((u, unidad) => ({
    id: linea.id,
    unidad,
    posicion: linea.posicion,
    productoId: u.productoId,
    cantidad: "1",
    unidadDeVenta: "UNIDAD",
    varianteOpcionId: u.varianteOpcionId,
    varianteVersionDeOpcionId: u.varianteVersionDeOpcionId,
    opciones: u.opciones,
  }));
}

/**
 * Stock pide una posición distinta por renglón (la usa para nombrar el renglón de un error o de una falta de receta; no la guarda). Cada línea conserva la suya;
 * la segunda y siguientes con una posición repetida (las unidades de un mismo combo) reciben las siguientes a la mayor, en el orden dado: el mismo ticket arma
 * siempre los mismos renglones (la salida es idempotente por ejemplar). Previene: una salida de stock rechazada por traer el combo como varios renglones.
 */
export function conPosicionesUnicas(lineas: readonly LineaParaStock[]): LineaParaStock[] {
  let siguiente = Math.max(0, ...lineas.map((l) => l.posicion));
  const vistas = new Set<number>();
  return lineas.map((l) => {
    if (!vistas.has(l.posicion)) {
      vistas.add(l.posicion);
      return l;
    }
    siguiente += 1;
    return { ...l, posicion: siguiente };
  });
}

/**
 * Los renglones de la salida, uno por línea y en el orden dado. La cantidad sale como texto decimal canónico. Una línea con variante pero sin la
 * versión sellada (anterior a 0036) no se puede explotar con el factor de lo que se vendió: `VARIANTE_SIN_VERSION_SELLADA`, y el cierre falla
 * cerrado en vez de descontar con un factor supuesto. Una línea sin variante no lleva versión.
 */
export function renglonesParaStock(
  lineas: readonly LineaParaStock[],
): Resultado<readonly RenglonDeSalidaDeStock[], "VARIANTE_SIN_VERSION_SELLADA"> {
  const renglones: RenglonDeSalidaDeStock[] = [];
  for (const linea of lineas) {
    if (linea.varianteOpcionId !== null && linea.varianteVersionDeOpcionId === null) {
      return err("VARIANTE_SIN_VERSION_SELLADA");
    }
    renglones.push({
      renglon: `${linea.id}:${linea.unidad ?? 0}`,
      posicion: linea.posicion,
      productoId: linea.productoId,
      cantidad: cantidadATexto(cantidadDesdeTexto(linea.cantidad)),
      unidadDeVentaId: linea.unidadDeVenta,
      ...(linea.varianteVersionDeOpcionId === null
        ? {}
        : { varianteVersionDeOpcionId: linea.varianteVersionDeOpcionId }),
      opciones: linea.opciones.map((o) => ({ versionDeOpcionId: o.versionDeOpcionId })),
    });
  }
  return ok(renglones);
}

/**
 * El detalle con que queda en el libro de stock la devolución de un ticket anulado. Es SOLO el número del ticket: el motivo que escribe quien anula
 * (hasta 500 caracteres, con signos que el detalle de stock no admite) no viaja, así un motivo válido para ventas nunca hace fallar la devolución.
 */
export const detalleDeLaDevolucionDeStock = (numeroDeTicket: number): string =>
  `Anulación del ticket ${numeroDeTicket}`;

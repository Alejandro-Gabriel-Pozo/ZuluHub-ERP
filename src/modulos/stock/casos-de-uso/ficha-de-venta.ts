import type { ContextoOperativo } from "../../../contexto/contexto";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { PORCIONES_PERMITIDAS } from "../../catalogo/publico";
import { valoresDeVenta } from "../dominio/valores-de-venta";
import type { TxDeConsultasDeStock } from "./contrato";

type Tx = TxDeConsultasDeStock;

/** Precio sin IVA, food cost y margen de la receta (con IVA excluido del precio; ver `valoresDeVenta`). Cada dato es `null` si no se puede calcular: la ficha dice «Sin dato», nunca un número inventado. */
export type VentaDeFicha = Readonly<{
  /** El precio de venta sin IVA, a 2 decimales (pesos). */
  precioSinIva: string | null;
  /** Costo sobre precio sin IVA, en %, a 1 decimal; puede pasar de 100. */
  foodCost: string | null;
  /** Precio sin IVA menos costo, a 2 decimales y con signo. */
  margen: string | null;
  /** Margen sobre precio sin IVA, en %, a 1 decimal y con signo. */
  margenPorcentaje: string | null;
}>;

/** Todo sin dato: lo que la ficha dice cuando no se puede calcular (nunca un número inventado). */
const SIN_DATO: VentaDeFicha = {
  precioSinIva: null,
  foodCost: null,
  margen: null,
  margenPorcentaje: null,
};

const UNO = cantidadDesdeTexto("1").unidades;
/**
 * Los pasos de una venta por fracciones (2, 4 y 8 porciones: ½, ¼, ⅛), en unidades mínimas de cantidad. El precio de un producto vendido por fracciones es el de la unidad ENTERA (CYN 181; dueño,
 * 17/12/2026: el food cost de la pizza por fracciones se calcula sobre la entera): con uno de estos pasos el food cost sigue siendo el de una unidad. La lista de porciones es la del catálogo (una sola vez).
 */
const PASOS_DE_FRACCIONES: ReadonlySet<bigint> = new Set(
  PORCIONES_PERMITIDAS.map((p) => UNO / BigInt(p)),
);

/** El precio de UNA unidad del producto, con IVA, y su alícuota en puntos: lo único que sirve para calcular un food cost. */
export type PrecioDeUnaUnidad = Readonly<{ precioConIva: string; ivaEnPuntos: string }>;

/**
 * El precio de venta vigente que sirve para el food cost: el de la sucursal (o, sin sucursal, el de la empresa), con alícuota conocida, en la unidad base del producto y con paso de 1 o de una fracción (½, ¼, ⅛: el precio es el de la unidad entera). Un producto sin precio, con
 * precio abierto, con precio por tamaño (no tiene uno solo, así que no hay fila de producto), sin alícuota o vendido por otra unidad o paso devuelve `null`. Lee dentro de la transacción de la consulta.
 */
export async function precioDeUnaUnidad(
  tx: Tx,
  contexto: ContextoOperativo,
  productoId: string,
  sucursalId: string | null,
): Promise<PrecioDeUnaUnidad | null> {
  const precio = await tx.productosParaStock.precioDeVenta(
    contexto.empresaId,
    productoId,
    sucursalId,
    contexto.ahora,
  );
  if (
    precio === null ||
    precio.precio === null ||
    precio.ivaEnPuntos === null ||
    precio.unidadDelPrecioId !== precio.unidadBaseId ||
    !(
      cantidadDesdeTexto(precio.pasoMinimo).unidades === UNO ||
      PASOS_DE_FRACCIONES.has(cantidadDesdeTexto(precio.pasoMinimo).unidades)
    )
  ) {
    return null;
  }
  return { precioConIva: precio.precio, ivaEnPuntos: precio.ivaEnPuntos };
}

/**
 * El precio sin IVA, el food cost y el margen de la ficha de una receta (el dueño aceptó el 02/12/2026 calcularlos sobre el precio sin IVA). Se calculan SOLO con el costo completo de la receta y con el precio de UNA
 * unidad (`precioDeUnaUnidad`); sin eso, o con el costo incompleto, todo es `null`.
 * La cuenta es el cálculo puro de dinero (`valoresDeVenta`); acá solo se juntan los datos. Lee dentro de la transacción de la consulta.
 */
export async function ventaDeLaFicha(
  tx: Tx,
  contexto: ContextoOperativo,
  productoId: string,
  sucursalId: string | null,
  costoPorUnidad: string | null,
): Promise<VentaDeFicha> {
  if (costoPorUnidad === null) return SIN_DATO;
  const precio = await precioDeUnaUnidad(tx, contexto, productoId, sucursalId);
  if (precio === null) return SIN_DATO;
  return valoresDeVenta(costoPorUnidad, precio.precioConIva, precio.ivaEnPuntos) ?? SIN_DATO;
}

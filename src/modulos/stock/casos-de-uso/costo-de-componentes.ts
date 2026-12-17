import type { ClaseDeUso } from "../../catalogo/publico";
import { formatearDecimalFijo } from "../../../primitivas/cantidad/decimal-fijo";

/** Escala del costo (`numeric(18,6)`): los costos de la receta salen con 6 decimales, en pesos (`ARS`). */
export const ESCALA_DEL_COSTO = 6;
export const costoATexto = (unidades: bigint): string =>
  formatearDecimalFijo(unidades, ESCALA_DEL_COSTO);

/** Lo que se sabe de cada componente de una versión, por su clave (id del artículo o del elaborado). */
export type Resuelto = Readonly<{
  clave: string;
  numero: number;
  productoId: string;
  nombre: string;
  tipo: "ARTICULO" | "ELABORADO";
  clase: ClaseDeUso;
  cantidad: string;
  unidadId: string;
  perdida: string;
  /** La unidad de stock del artículo o la base del elaborado, en la que va el costo. */
  unidadDeCosto: string;
  articuloId: string | null;
}>;

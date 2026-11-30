import { formatearImporte } from "../../../patrones/formato-fiscal";
import { cantidadConUnidad } from "../../produccion/modelo-de-ordenes";
import { hrefDeLectura } from "../lectura/modelo-de-lectura";

/**
 * El modelo de vista de «Valorizado» (DEC-STK-009): de lo que entrega la composición, el selector de depósitos, el total y una tarjeta por artículo con su existencia, su costo por unidad y su valor.
 * Lo que no tiene costo no muestra costo ni valor (nunca cero) y lleva aparte sus unidades «sin costo»; el total es el de la composición, la pantalla no suma ni redondea nada. Importes y cantidades son texto
 * decimal: nunca pasan por `Number` (ADR-006). Puro.
 */

export type ValorizadoDeLaComposicion = Readonly<{
  depositos: readonly Readonly<{ id: string; nombre: string }>[];
  depositoId: string | null;
  valorTotal: string;
  paresConUnidadesSinCosto: number;
  filas: readonly Readonly<{
    articuloId: string;
    nombre: string;
    unidadId: string;
    existencia: string;
    costoUnitario: string | null;
    valor: string | null;
    cantidadSinCosto: string;
  }>[];
  siguiente: string | null;
}>;

type FilaDeValorizado = Readonly<{
  id: string;
  titulo: string;
  existencia: string;
  /** `null` si el par nunca tuvo costo. */
  costo: string | null;
  /** `null` si el par nunca tuvo costo. */
  valor: string | null;
  /** Las unidades que el costo no cubre, con su unidad; `null` si no hay. */
  sinCosto: string | null;
}>;

export type VistaDeValorizado = Readonly<{
  opciones: readonly Readonly<{ id: string; nombre: string; href: string; actual: boolean }>[];
  /** El total del depósito elegido, ya formateado. */
  total: string;
  /** Hay pares con unidades que el total no incluye. */
  totalIncompleto: boolean;
  filas: readonly FilaDeValorizado[];
  /** Adónde lleva «Siguiente», o `null` si no hay más. */
  hrefDeSiguiente: string | null;
}>;

const ES_CERO = /^-?0+(?:\.0+)?$/;

export function armarElValorizado(dato: ValorizadoDeLaComposicion): VistaDeValorizado {
  return {
    opciones: dato.depositos.map((d) => ({
      id: d.id,
      nombre: d.nombre,
      href: hrefDeLectura("valorizado", d.id),
      actual: d.id === dato.depositoId,
    })),
    total: formatearImporte(dato.valorTotal),
    totalIncompleto: dato.paresConUnidadesSinCosto > 0,
    filas: dato.filas.map((f) => ({
      id: `${f.articuloId}`,
      titulo: f.nombre,
      existencia: cantidadConUnidad(f.existencia, f.unidadId),
      costo: f.costoUnitario === null ? null : formatearImporte(f.costoUnitario),
      valor: f.valor === null ? null : formatearImporte(f.valor),
      sinCosto: ES_CERO.test(f.cantidadSinCosto)
        ? null
        : cantidadConUnidad(f.cantidadSinCosto, f.unidadId),
    })),
    hrefDeSiguiente:
      dato.siguiente === null ? null : hrefDeLectura("valorizado", dato.depositoId, dato.siguiente),
  };
}

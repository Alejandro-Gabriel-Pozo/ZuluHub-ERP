import type { Porcentaje } from "../../../primitivas/cantidad/porcentaje";
import { importeCero, type Importe } from "../../../primitivas/dinero/importe";
import {
  exactoDeImporte,
  porcentajeDeImporte,
  sumarExactos,
  type MontoExacto,
} from "../../../primitivas/dinero/monto-exacto";
import { ARS } from "../../../primitivas/dinero/moneda";
import { prorratear } from "../../../primitivas/dinero/prorrateo";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/** Lo que entra por cada habitación: el alojamiento pactado (IVA incluido, sin consumos) y el porcentaje que quedó al poner la agencia (DEC-RES-240). */
export type BaseDeComision = Readonly<{ base: Importe; porcentaje: Porcentaje }>;

export type Comisiones = Readonly<{
  /** La suma exacta redondeada UNA vez al centavo. */
  total: Importe;
  /** La parte de cada habitación, en el mismo orden; suman exactamente `total` (restos mayores). */
  partes: readonly Importe[];
}>;

/** Las comisiones de un grupo de habitaciones en pesos. Redondear cada una por separado haría que la suma no cierre con el total. */
export function comisionesDe(bases: readonly BaseDeComision[]): Comisiones {
  const exactas = bases.map((b) => porcentajeDeImporte(b.base, b.porcentaje));
  const suma = exactas.reduce<MontoExacto>(sumarExactos, exactoDeImporte(importeCero(ARS)));
  const total = redondear(suma, POLITICA_VIGENTE);
  return { total, partes: prorratear(total, exactas) };
}

import { importeCero, restar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import type { FacturaACuentaDeLaEstadia } from "./facturas-a-cuenta-de-la-estadia";

/** Qué mantiene abierto un folio, a partir de datos ya leídos: sin base. Quién los lee es `estado-del-folio.ts`. */
export type MotivoDeFolioAbierto =
  | Readonly<{ tipo: "FALTA_COBRAR"; importe: Importe }>
  | Readonly<{ tipo: "A_FAVOR"; importe: Importe }>
  | Readonly<{ tipo: "A_CUENTA"; factura: FacturaACuentaDeLaEstadia }>
  | Readonly<{ tipo: "SIN_PRECIO"; noches: number }>;

/** Lo que ve quien no puede ver cuentas corrientes: que hay algo a cuenta, sin quién, qué factura ni cuánto. */
export type MotivoVisible = MotivoDeFolioAbierto | Readonly<{ tipo: "RESTO_A_CUENTA" }>;

export type EstadoDelFolio = Readonly<{
  cerrado: boolean;
  motivos: readonly MotivoDeFolioAbierto[];
}>;

export function motivosDelFolio(
  dato: Readonly<{
    directo: Importe;
    aCuenta: readonly FacturaACuentaDeLaEstadia[];
    nochesSinPrecio: number;
  }>,
): readonly MotivoDeFolioAbierto[] {
  const motivos: MotivoDeFolioAbierto[] = [];
  if (dato.directo.unidades > 0n) motivos.push({ tipo: "FALTA_COBRAR", importe: dato.directo });
  motivos.push(...dato.aCuenta.map((factura) => ({ tipo: "A_CUENTA" as const, factura })));
  if (dato.directo.unidades < 0n) {
    motivos.push({ tipo: "A_FAVOR", importe: restar(importeCero(ARS), dato.directo) });
  }
  if (dato.nochesSinPrecio > 0) {
    motivos.push({ tipo: "SIN_PRECIO", noches: dato.nochesSinPrecio });
  }
  return motivos;
}

/** Cerrado: salió (o se canceló, o no se presentó) y no queda ningún motivo. En la casa o sin entrar, sigue abierto. */
export function estaCerrado(estado: string, motivos: readonly MotivoDeFolioAbierto[]): boolean {
  return ["FINALIZADA", "CANCELADA", "NO_SHOW"].includes(estado) && motivos.length === 0;
}

/** El recorte para quien no tiene `cuenta_corriente.ver` (lo decide el servidor): todas las facturas a cuenta quedan en una sola línea sin datos. */
export function motivosVisibles(
  motivos: readonly MotivoDeFolioAbierto[],
  veCuentaCorriente: boolean,
): readonly MotivoVisible[] {
  if (veCuentaCorriente || !motivos.some((m) => m.tipo === "A_CUENTA")) return motivos;
  const antes = motivos.findIndex((m) => m.tipo === "A_CUENTA");
  const visibles: MotivoVisible[] = motivos.filter((m) => m.tipo !== "A_CUENTA");
  visibles.splice(antes, 0, { tipo: "RESTO_A_CUENTA" });
  return visibles;
}

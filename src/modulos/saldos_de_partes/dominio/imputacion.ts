import { restar, type Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";

/**
 * «IMPUTAR A LO MÁS ANTIGUO» (decisión del dueño, 16/11, C4): es el valor PROPUESTO para repartir un pago entre los cargos abiertos, no una perilla;
 * la empresa puede elegir otro reparto. Ordena por vencimiento (los que no vencen, al final), luego por antigüedad y luego por id (así dos cargos
 * iguales siempre salen en el mismo orden), y reparte sin pasar lo pendiente de cada cargo. No redondea: los importes ya vienen en centavos.
 * Puro: sin reloj ni azar.
 */
export type CargoAbierto = Readonly<{
  id: string;
  venceEl: FechaCivil | null;
  registradoEn: Date;
  pendiente: Importe;
}>;

export type ImputacionRepartida = Readonly<{ cargoId: string; importe: Importe }>;

export type ErrorDeReparto = "IMPORTE_SUPERA_LO_ADEUDADO" | "IMPORTE_INVALIDO";

/** El orden de los cargos del más antiguo al más nuevo: el del reparto, y el de toda lista de lo que un pago cubrió. */
export function compararPorAntiguedad(
  a: Pick<CargoAbierto, "id" | "venceEl" | "registradoEn">,
  b: Pick<CargoAbierto, "id" | "venceEl" | "registradoEn">,
): number {
  if (a.venceEl !== b.venceEl) {
    // Stryker disable next-line ConditionalExpression: `null < texto` es falso, así que la comparación de abajo también devuelve 1.
    if (a.venceEl === null) return 1;
    if (b.venceEl === null) return -1;
    // Stryker disable next-line EqualityOperator: los iguales no llegan acá.
    return a.venceEl < b.venceEl ? -1 : 1;
  }
  const dias = a.registradoEn.getTime() - b.registradoEn.getTime();
  // Stryker disable next-line EqualityOperator: el cero no llega acá.
  if (dias !== 0) return dias < 0 ? -1 : 1;
  // Stryker disable next-line EqualityOperator,ConditionalExpression: `sort` solo mira si es negativo y los ids no se repiten; que salga -1 cuando corresponde lo fija la prueba «por id».
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function repartirLoMasAntiguo(
  cargosAbiertos: readonly CargoAbierto[],
  importe: Importe,
): Resultado<ImputacionRepartida[], ErrorDeReparto> {
  if (importe.unidades <= 0n) return err("IMPORTE_INVALIDO");
  const reparto: ImputacionRepartida[] = [];
  let falta = importe;
  for (const cargo of [...cargosAbiertos].sort(compararPorAntiguedad)) {
    if (falta.unidades === 0n) break;
    if (cargo.pendiente.moneda !== importe.moneda) return err("IMPORTE_INVALIDO");
    if (cargo.pendiente.unidades <= 0n) continue;
    // Stryker disable next-line EqualityOperator: si son iguales, los dos importes valen lo mismo.
    const toma = cargo.pendiente.unidades < falta.unidades ? cargo.pendiente : falta;
    reparto.push({ cargoId: cargo.id, importe: toma });
    falta = restar(falta, toma);
  }
  if (falta.unidades > 0n) return err("IMPORTE_SUPERA_LO_ADEUDADO");
  return ok(reparto);
}

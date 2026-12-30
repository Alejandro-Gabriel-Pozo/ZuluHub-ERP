import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte } from "./decimal";
import { motivoDeAnulacionDesdeTexto } from "./motivo";

/**
 * El IVA tal como está IMPRESO en el papel del proveedor (dueño, A-68 y respuesta provisoria sujeta al contador): se guarda siempre y la deuda es el total del papel. Sin dato, rige el calculado, como siempre.
 *  - **Crédito computable**: el impreso con tope neto × alícuota; lo que pase del tope es el excedente no computable (nunca «otro tributo»). Si el impreso es menor, se computa solo lo impreso.
 *  - **Tolerancia** por alícuota: $ 1 o 0,01 % del IVA calculado, lo que sea mayor. Dentro, no se pide nada; fuera, hace falta un motivo y se puede seguir.
 * Todo en centavos (`bigint`): nunca `number` para un importe.
 */

export const TOLERANCIA_DEL_IVA_IMPRESO_EN_CENTAVOS = 100n;
/** 0,01 % es una parte en diez mil. */
const PARTES_DE_LA_TOLERANCIA = 10_000n;
/** Una por alícuota: nunca más que las que existen. */
const MAXIMO_DE_IMPORTES_IMPRESOS = 8;

export type EntradaDeIvaImpreso = Readonly<{
  importes: readonly Readonly<{ alicuota: string; importe: string }>[];
  motivo?: string | null | undefined;
}>;

export type ErrorDeIvaImpreso = "IVA_IMPRESO_INVALIDO" | "IVA_IMPRESO_SIN_MOTIVO";

/** Lo que dice el sistema de una alícuota presente en el comprobante: el neto, el IVA calculado y el tope (neto × alícuota), en centavos. */
type AlicuotaConIva = Readonly<{ neto: bigint; iva: bigint; tope: bigint }>;

export type IvaImpresoAplicado = Readonly<{
  porAlicuota: ReadonlyMap<string, Readonly<{ iva: bigint; computable: bigint }>>;
  /** El motivo, ya validado; `null` si nada quedó fuera de la tolerancia. */
  motivo: string | null;
}>;

export function toleranciaDelIvaImpreso(calculado: bigint): bigint {
  const proporcional = calculado / PARTES_DE_LA_TOLERANCIA;
  return proporcional > TOLERANCIA_DEL_IVA_IMPRESO_EN_CENTAVOS
    ? proporcional
    : TOLERANCIA_DEL_IVA_IMPRESO_EN_CENTAVOS;
}

/**
 * Aplica lo impreso sobre las sumas del comprobante. `tope` dice neto × alícuota, o `null` si esa alícuota no lleva IVA: un IVA escrito para una así, para una que no está, repetido o negativo, es
 * inválido (nunca se ignora en silencio).
 */
export function aplicarIvaImpreso<A extends string | null>(
  entrada: EntradaDeIvaImpreso | null | undefined,
  sumas: ReadonlyMap<A, Readonly<{ neto: bigint; iva: bigint }>>,
  tope: (alicuota: A, neto: bigint) => bigint | null,
): Resultado<IvaImpresoAplicado, ErrorDeIvaImpreso> {
  if (entrada === null || entrada === undefined)
    return ok({ porAlicuota: new Map(), motivo: null });
  const presentes = new Map<string, AlicuotaConIva>();
  for (const [alicuota, suma] of sumas) {
    const maximo = tope(alicuota, suma.neto);
    if (alicuota !== null && maximo !== null) presentes.set(alicuota, { ...suma, tope: maximo });
  }
  const porAlicuota = new Map<string, Readonly<{ iva: bigint; computable: bigint }>>();
  let fuera = false;
  for (const { alicuota, importe } of entrada.importes) {
    const presente = presentes.get(alicuota);
    const impreso = leerImporte(importe);
    if (presente === undefined || porAlicuota.has(alicuota) || impreso === null || impreso < 0n) {
      return err("IVA_IMPRESO_INVALIDO");
    }
    const diferencia = impreso > presente.iva ? impreso - presente.iva : presente.iva - impreso;
    if (diferencia > toleranciaDelIvaImpreso(presente.iva)) fuera = true;
    porAlicuota.set(alicuota, {
      iva: impreso,
      computable: impreso < presente.tope ? impreso : presente.tope,
    });
  }
  // Con el comprobante entero en IVA cero no hay motivo que guardar (la base no lo admite sobre un IVA cero, 0332): no se pide ni se toma, y no queda nadie trabado.
  let total = 0n;
  for (const [alicuota, presente] of presentes) {
    total += porAlicuota.get(alicuota)?.iva ?? presente.iva;
  }
  if (!fuera || total === 0n) return ok({ porAlicuota, motivo: null });
  const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
  return motivo.ok ? ok({ porAlicuota, motivo: motivo.valor }) : err("IVA_IMPRESO_SIN_MOTIVO");
}

/** Lo que mandó la pantalla, con lista de permitidos: `null` si no escribió ningún IVA; `undefined` si no tiene la forma (se rechaza). Los valores se validan al hacer las cuentas. */
export function leerIvaImpreso(valor: unknown): EntradaDeIvaImpreso | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) return undefined;
  const { importes, motivo, ...resto } = valor as Record<string, unknown>;
  if (Object.keys(resto).length > 0 || !Array.isArray(importes)) return undefined;
  if (importes.length > MAXIMO_DE_IMPORTES_IMPRESOS) return undefined;
  if (motivo !== undefined && motivo !== null && typeof motivo !== "string") return undefined;
  const leidos: { alicuota: string; importe: string }[] = [];
  for (const crudo of importes as unknown[]) {
    const i = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<string, unknown>;
    const { alicuota, importe, ...demas } = i;
    if (Object.keys(demas).length > 0) return undefined;
    if (typeof alicuota !== "string" || typeof importe !== "string") return undefined;
    leidos.push({ alicuota, importe });
  }
  return leidos.length === 0 ? null : { importes: leidos, motivo: motivo ?? null };
}

/** Lo que el IVA impreso suma a la huella del pedido; nada si no se escribió (lo ya guardado sigue dando la misma huella). */
export const camposDeHuellaDelIvaImpreso = (
  entrada: EntradaDeIvaImpreso | null | undefined,
): string[] =>
  entrada === null || entrada === undefined
    ? []
    : [
        `iva-impreso:${JSON.stringify([entrada.importes.map((i) => [i.alicuota, i.importe]), entrada.motivo ?? null])}`,
      ];

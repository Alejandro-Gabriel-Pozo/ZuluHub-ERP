import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";

/**
 * Cómo se escribe con qué se saldó una venta a cuenta (el dueño, 26/12/2026): con una sola forma, su rótulo («Cobrado», «Saldado con nota de crédito», «Saldado por compensación»); con varias, cada
 * rótulo con su importe. No calcula nada: los importes vienen del servidor. «Saldado por compensación» no es «Cobrado» y no suma en la caja.
 */
type Importe = Readonly<{ moneda: string; monto: string }>;

export type SaldadoParaLaPantalla = Readonly<{
  cobrado: Importe;
  notaDeCredito: Importe;
  compensado: Importe;
}>;

/** Un importe ya formateado que no se parte: con espacio duro, «$» y la cifra quedan siempre en el mismo renglón. */
export const sinCorte = (importeFormateado: string): string =>
  importeFormateado.replaceAll(" ", "\u00a0");

const partesDe = (s: SaldadoParaLaPantalla) =>
  [
    { rotulo: "ventas.cobro.cobrado", monto: s.cobrado.monto },
    { rotulo: "ventas.ticket.estado.saldado_con_nota_de_credito", monto: s.notaDeCredito.monto },
    { rotulo: "ventas.ticket.estado.saldado_por_compensacion", monto: s.compensado.monto },
  ] as const;

const conImporte = (monto: string): boolean => monto !== "0.00";

/** ¿Se saldó SOLO con plata? Entonces se escribe como un cobrado cualquiera. */
export const saldadoSoloConPlata = (s: SaldadoParaLaPantalla): boolean =>
  conImporte(s.cobrado.monto) &&
  !conImporte(s.notaDeCredito.monto) &&
  !conImporte(s.compensado.monto);

export function textoDelSaldado(s: SaldadoParaLaPantalla): string {
  const usadas = partesDe(s).filter((p) => conImporte(p.monto));
  const [unica, ...otras] = usadas;
  if (unica === undefined) throw new RangeError("saldado: sin ninguna forma");
  if (otras.length === 0) return texto({}, unica.rotulo);
  return usadas
    .map((p) => `${texto({}, p.rotulo)} ${sinCorte(formatearImporte(p.monto))}`)
    .join(" · ");
}

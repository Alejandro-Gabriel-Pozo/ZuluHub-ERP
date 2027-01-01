import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";

/** Lo que la salida necesita saber de un cobro de la estadía. */
export type CobroDeLaSalida = Readonly<{
  cobroId: string;
  clienteId: string;
  total: string;
  devuelto: string;
  anulado: boolean;
  creadoEn: Date;
}>;

/** Una factura de la estadía que deja deuda en una cuenta corriente y sigue valiendo. */
export type FacturaPasadaACuenta = Readonly<{
  clienteId: string | null;
  creadoEn: Date;
  /** El importe a cuenta declarado o, sin él, el total del comprobante. */
  aCuenta: string;
  /** Sin importe declarado: se cargó el total y lo cobrado antes se descontó sobre ese cargo (0276). */
  aCuentaEsElTotal: boolean;
  /** Lo que sus notas de crédito autorizadas le sacaron. */
  acreditado: string;
}>;

/**
 * ¿Este cobro descuenta la deuda de una factura a cuenta? Cobrado ANTES de emitirla, de quien la recibe, sin anular, sin devoluciones y sin factura de seña (esa ya se descontó en sus renglones). La
 * MISMA regla que aplica los cobros al cargo en la cuenta corriente.
 */
export function cobroDescuentaLaFactura(
  cobro: CobroDeLaSalida,
  factura: Readonly<{ clienteId: string | null; creadoEn: Date }>,
  conFacturaDeSena: ReadonlySet<string>,
): boolean {
  return (
    !cobro.anulado &&
    cobro.devuelto === "0.00" &&
    cobro.clienteId === factura.clienteId &&
    cobro.creadoEn <= factura.creadoEn &&
    !conFacturaDeSena.has(cobro.cobroId)
  );
}

const aImporte = (t: string) => importeDesdeTexto(ARS, t);

/**
 * Lo que falta cobrar al huésped al irse: el saldo de la estadía menos lo que ya quedó como deuda en una cuenta corriente (lo que paga la empresa no se le reclama a quien sale). Nunca negativo. Un
 * cobro descuenta una sola factura, de la más vieja a la más nueva.
 */
export function faltaCobrarDirecto(
  saldo: string,
  facturas: readonly FacturaPasadaACuenta[],
  cobros: readonly CobroDeLaSalida[],
  conFacturaDeSena: ReadonlySet<string>,
): string {
  const libres = new Map(cobros.map((c) => [c.cobroId, aImporte(c.total)]));
  let falta = aImporte(saldo);
  const deLaMasVieja = [...facturas].sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime());
  for (const f of deLaMasVieja) {
    let enCuenta = aImporte(f.aCuenta);
    if (f.aCuentaEsElTotal) {
      for (const c of cobros) {
        if (!cobroDescuentaLaFactura(c, f, conFacturaDeSena)) continue;
        const libre = libres.get(c.cobroId) ?? importeCero(ARS);
        const usado = libre.unidades < enCuenta.unidades ? libre : enCuenta;
        libres.set(c.cobroId, restar(libre, usado));
        enCuenta = restar(enCuenta, usado);
      }
    }
    const queda = restar(enCuenta, aImporte(f.acreditado));
    if (queda.unidades > 0n) falta = restar(falta, queda);
  }
  return importeATexto(falta.unidades > 0n ? falta : importeCero(ARS));
}

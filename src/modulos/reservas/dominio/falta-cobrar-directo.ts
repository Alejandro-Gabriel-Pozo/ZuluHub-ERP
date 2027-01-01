import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
  type Importe,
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
  comprobanteId: string;
  clienteId: string | null;
  creadoEn: Date;
  /** El importe a cuenta declarado o, sin él, el total del comprobante. */
  aCuenta: string;
  /** Sin importe declarado: se cargó el total y lo cobrado antes se descontó sobre ese cargo (0276). */
  aCuentaEsElTotal: boolean;
  /** Lo que sus notas de crédito autorizadas le sacaron. */
  acreditado: string;
}>;

/** Por factura YA cargada a la cuenta, cuánto cubre HOY de ella cada cobro de la estadía (el libro: lo deshecho no cuenta). Sin entrada: todavía no se cargó. */
export type CubiertoEnElLibro = ReadonlyMap<string, ReadonlyMap<string, string>>;

/**
 * ¿Este cobro va a descontar la deuda de una factura a cuenta al cargarse? Cobrado ANTES de emitirla, de quien la recibe, sin anular, sin devoluciones y sin factura de seña (esa ya se descontó en sus renglones). La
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
 * Lo que falta cobrar al huésped: el saldo de la estadía menos lo que quedó como deuda en una cuenta corriente (lo que paga la empresa no se le reclama). Nunca negativo. En una factura ya cargada
 * se descuenta lo que sus cobros cubren HOY según el libro; en una sin cargar, lo que van a cubrir. Un cobro no se cuenta dos veces: de la factura más vieja a la más nueva.
 */
export function faltaCobrarDirecto(
  saldo: string,
  facturas: readonly FacturaPasadaACuenta[],
  cobros: readonly CobroDeLaSalida[],
  conFacturaDeSena: ReadonlySet<string>,
  enElLibro: CubiertoEnElLibro,
): string {
  const libres = new Map(cobros.map((c) => [c.cobroId, aImporte(c.total)]));
  const tomar = (cobroId: string, tope: Importe): Importe => {
    const libre = libres.get(cobroId) ?? importeCero(ARS);
    const usado = libre.unidades < tope.unidades ? libre : tope;
    libres.set(cobroId, restar(libre, usado));
    return usado;
  };
  // Primero lo que ya está en el libro: lo que quedó libre es lo único que puede cubrir una sin cargar.
  for (const cubierto of enElLibro.values()) {
    for (const [cobroId, importe] of cubierto) tomar(cobroId, aImporte(importe));
  }
  let falta = aImporte(saldo);
  const deLaMasVieja = [...facturas].sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime());
  for (const f of deLaMasVieja) {
    let enCuenta = aImporte(f.aCuenta);
    const cubierto = enElLibro.get(f.comprobanteId);
    if (cubierto !== undefined) {
      for (const importe of cubierto.values()) enCuenta = restar(enCuenta, aImporte(importe));
    } else if (f.aCuentaEsElTotal) {
      for (const c of cobros) {
        if (!cobroDescuentaLaFactura(c, f, conFacturaDeSena)) continue;
        enCuenta = restar(enCuenta, tomar(c.cobroId, enCuenta));
      }
    }
    const queda = restar(enCuenta, aImporte(f.acreditado));
    if (queda.unidades > 0n) falta = restar(falta, queda);
  }
  return importeATexto(falta.unidades > 0n ? falta : importeCero(ARS));
}

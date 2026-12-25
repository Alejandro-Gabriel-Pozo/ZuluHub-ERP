import {
  centavosDeUnImporte,
  importeATextoDeCentavos,
} from "../../../../../src/primitivas/comprobante-fiscal/desglose";
import { ALICUOTAS_DE_UN_CONCEPTO } from "./modelo-de-ventas-cargadas";
import type { ValoresInicialesDeLaCarga } from "./modelo-de-carga-de-comprobante";

/**
 * El modelo de la pantalla «Corregir» (CVC-3d-2b): de un comprobante cargado saca lo que precarga el formulario de la carga. Puro: sin React ni servidor. SUPUESTO (DEC-CVC-051): solo se corrige una FACTURA A, B o C
 * que no está anulada (una nota o un tique se anula y se carga de nuevo); revertirlo es ampliar `sePuedeCorregir` y precargar la factura de la nota. El importe de cada renglón es el que se escribió al cargar: el neto en A y C y
 * el neto más su IVA en B (donde se escribe con IVA incluido); lo vuelve a calcular el servidor.
 */

/** Lo que de un detalle hace falta para precargar (estructural: la UI no importa la composición). */
export type DetalleParaCorregir = Readonly<{
  estado: string;
  tipo: string;
  puntoId: string;
  numero: number;
  fecha: string;
  receptorDocumento: string | null;
  receptorNombre: string | null;
  cae: string | null;
  clienteId: string | null;
  clienteNombre: string | null;
  aCuenta: boolean;
  lineas: readonly Readonly<{
    conceptoId: string;
    alicuota: string;
    neto: string;
    iva: string;
  }>[];
}>;

const ALICUOTAS_OFRECIDAS: ReadonlySet<string> = new Set(ALICUOTAS_DE_UN_CONCEPTO.map(([a]) => a));
const LETRA_DE_UNA_FACTURA = /^FACTURA_([ABC])$/;

/** La letra de una factura A, B o C (`null` si no es una de ellas). */
export const letraDeUnaFacturaCorregible = (tipo: string): string | null =>
  LETRA_DE_UNA_FACTURA.exec(tipo)?.[1] ?? null;

/** Los valores con los que abre «Corregir»; `null` si el comprobante no se puede corregir desde esta pantalla (no es una factura A, B o C, está anulado o algún renglón no se puede precargar). */
export function valoresParaCorregir(d: DetalleParaCorregir): ValoresInicialesDeLaCarga | null {
  const letra = letraDeUnaFacturaCorregible(d.tipo);
  if (letra === null || d.estado === "ANULADO" || d.lineas.length === 0) return null;
  const renglones: ValoresInicialesDeLaCarga["renglones"][number][] = [];
  for (const [i, l] of d.lineas.entries()) {
    const neto = centavosDeUnImporte(l.neto);
    const iva = l.iva === "0.00" || l.iva === "0" ? 0n : centavosDeUnImporte(l.iva);
    if (neto === null || iva === null || !ALICUOTAS_OFRECIDAS.has(l.alicuota)) return null;
    renglones.push({
      clave: i,
      conceptoId: l.conceptoId,
      alicuota: l.alicuota,
      importe: importeATextoDeCentavos(letra === "B" ? neto + iva : neto),
    });
  }
  return {
    puntoId: d.puntoId,
    letra,
    fecha: d.fecha,
    numero: String(d.numero),
    renglones,
    documento: d.receptorDocumento ?? "",
    nombre: d.receptorNombre ?? "",
    cae: d.cae ?? "",
    cliente:
      d.clienteId === null
        ? null
        : { id: d.clienteId, nombre: d.clienteNombre ?? "", documento: null },
    aCuenta: d.aCuenta,
  };
}

export const sePuedeCorregir = (d: DetalleParaCorregir): boolean => valoresParaCorregir(d) !== null;

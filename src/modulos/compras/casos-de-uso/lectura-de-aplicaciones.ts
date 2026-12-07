import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { exigirAlcanceDelComprobante } from "./comun";
import type { DependenciasDeConsultasDeCompras, TxDeConsultasDeCompras } from "./contrato";
import { LIMITE_DE_PAGOS, conAlcanceTotal, type RLectura } from "./lectura-de-pagos-a-cuenta";

/** Lo que se aplicó de saldos a favor contra un comprobante (Compras CP-2c-2). Su propio archivo para que `lectura-de-pagos-a-cuenta.ts` no pase el tope de líneas. SOLO LECTURA. */

export type AplicacionAlComprobante = Readonly<{
  pagoId: string;
  tipo: "PAGO" | "ANTICIPO";
  fechaDePago: string;
  /** Texto decimal en pesos: lo aplicado de ese pago contra el comprobante (lo que el pago imputó al pagarse no cuenta). */
  aplicado: string;
}>;

export type AplicacionesDelComprobante = Readonly<{
  proveedorId: string;
  /** Texto decimal en pesos: lo que falta pagar del comprobante en el libro (`"0.00"` si nada o si no tiene cargo en el libro). */
  pendiente: string;
  aplicaciones: readonly AplicacionAlComprobante[];
}>;

/**
 * Lo que se aplicó de saldos a favor (anticipos, excedentes y retenciones abiertas) contra UN comprobante, pago por pago, para mostrar «Aplicada» y ofrecer «Deshacer aplicación». Solo los pagos VIGENTES del proveedor del comprobante;
 * un comprobante de otra empresa, que no existe o fuera de alcance es `IDENTIFICADOR_INVALIDO` / `SUCURSAL_FUERA_DE_ALCANCE` sin leer nada más (no se distingue «no existe» de «no es tuyo»). Guard `comprobantes_de_proveedor.pagar`
 * (lo pone `leer`) y alcance sobre TODAS las sucursales (DEC-COM-048: lo aplicado sale de pagos y anticipos). Sin cargo en el libro, vacío.
 */
export function aplicacionesAlComprobanteDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ comprobanteId: string }>,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
): Promise<RLectura<AplicacionesDelComprobante>> {
  const { empresaId } = contexto;
  if (!esUuid(entrada.comprobanteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
  return conAlcanceTotal(tx, contexto, async () => {
    const comprobante = await tx.comprobantesDeProveedor.obtener(empresaId, entrada.comprobanteId);
    if (comprobante === null) return err("IDENTIFICADOR_INVALIDO");
    const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
    if (!alcance.ok) return err("SUCURSAL_FUERA_DE_ALCANCE");
    const pagos = await tx.retencionesDePago.pagosDeUnProveedor(
      empresaId,
      comprobante.proveedorId,
      LIMITE_DE_PAGOS,
    );
    const vigentes = pagos.filter((p) => !p.anulado);
    const pedidos = [];
    for (const { pago } of vigentes) {
      const retenciones = (await tx.pagosACuentaDeProveedor.retencionesDe(empresaId, pago.id)).map(
        (r) => r.numero,
      );
      pedidos.push({ pagoId: pago.id, retenciones });
    }
    const aplicado = await libro.aplicacionesAlComprobante(tx, contexto, {
      comprobanteId: comprobante.id,
      pagos: pedidos,
    });
    if (!aplicado.ok) throw new Error(`el libro no pudo leer lo aplicado: ${aplicado.error}`);
    const porPago = new Map(vigentes.map(({ pago }) => [pago.id, pago] as const));
    const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, {
      proveedorId: comprobante.proveedorId,
    });
    if (!abiertos.ok) throw new Error("no se pudieron leer los cargos abiertos del proveedor");
    return ok({
      proveedorId: comprobante.proveedorId,
      pendiente:
        abiertos.valor.find((c) => c.comprobanteId === comprobante.id)?.pendiente ?? "0.00",
      aplicaciones: aplicado.valor.flatMap((a) => {
        const pago = porPago.get(a.pagoId);
        return pago === undefined
          ? []
          : [
              {
                pagoId: a.pagoId,
                tipo: pago.tipo,
                fechaDePago: pago.fechaDePago,
                aplicado: a.aplicado,
              },
            ];
      }),
    });
  });
}

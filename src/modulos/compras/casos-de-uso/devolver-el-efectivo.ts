import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import type { IngresoDeCaja } from "./ingreso-de-caja";

/** El ingreso a caja que la composición suma a compras (sin él, con la caja cerrada no se anula: falla cerrado). */
export type ConIngresoDeCaja = Readonly<{ ingresoDeCaja?: IngresoDeCaja | undefined }>;

/**
 * La plata de un pago que se anula vuelve a la caja, en la transacción de quien llama: si su sesión sigue abierta, se anula el egreso ahí; si ya se cerró (la caja cerrada no se toca), entra como movimiento de hoy en la
 * caja abierta que eligió la persona (`devolverEnCajaId`, A-116). Sin elegirla, `CAJA_CERRADA_PARA_ANULAR` y no se anula nada. Una regla, un lugar: la usan el pago de una factura y el pago a cuenta.
 */
export async function devolverElEfectivo(
  dependencias: Pick<DependenciasDeCompras, "egresoDeCaja"> & ConIngresoDeCaja,
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{
    pagoId: string;
    motivo: string;
    cajaDeOrigenId?: string;
    devolverEnCajaId?: string | undefined;
    /** La línea en efectivo del pago (texto decimal): lo que entra si la caja de origen está cerrada. */
    efectivo: string;
  }>,
): Promise<Resultado<null, ErrorDeCompras>> {
  const { pagoId, motivo, cajaDeOrigenId, devolverEnCajaId } = entrada;
  const anulado = await dependencias.egresoDeCaja.anular(tx, contexto, {
    pagoId,
    motivo,
    ...(cajaDeOrigenId === undefined ? {} : { cajaId: cajaDeOrigenId }),
  });
  if (anulado.ok) return ok(null);
  if (anulado.error !== "CAJA_CERRADA_PARA_ANULAR" || devolverEnCajaId === undefined) {
    return err(anulado.error);
  }
  if (!esUuid(devolverEnCajaId)) return err("CAJA_NO_ENCONTRADA");
  if (dependencias.ingresoDeCaja === undefined) return err("INGRESO_DE_CAJA_RECHAZADO");
  const entro = await dependencias.ingresoDeCaja.devolverPago(tx, contexto, {
    cajaId: devolverEnCajaId,
    pagoId,
    importe: entrada.efectivo,
    motivo,
  });
  return entro.ok ? ok(null) : err(entro.error);
}

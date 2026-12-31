import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras, ErrorDeDevolucion } from "./errores";
import type { IngresoDeCaja } from "./ingreso-de-caja";

/** El ingreso a caja que la composición suma a compras (sin él, con la caja cerrada no se anula: falla cerrado). */
export type ConIngresoDeCaja = Readonly<{ ingresoDeCaja?: IngresoDeCaja | undefined }>;

/**
 * La plata de un pago que se anula vuelve a la caja, en la transacción de quien llama: si su sesión sigue abierta, se anula el egreso ahí; si ya se cerró (la caja cerrada no se toca), entra como movimiento de hoy en la
 * caja abierta que eligió la persona (`devolverEnCajaId`, A-116). Cuando hace falta elegirla, o la elegida no sirve, el error es `DEVOLUCION_EN_CAJA` con el motivo y lo que la pantalla necesita para elegir (sucursal y
 * efectivo, que salen del egreso, nunca del pedido) y no se anula nada. Una regla, un lugar: la usan el pago de una factura y el pago a cuenta.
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
  }>,
): Promise<Resultado<null, ErrorDeCompras>> {
  const { pagoId, motivo, cajaDeOrigenId, devolverEnCajaId } = entrada;
  const anulado = await dependencias.egresoDeCaja.anular(tx, contexto, {
    pagoId,
    motivo,
    ...(cajaDeOrigenId === undefined ? {} : { cajaId: cajaDeOrigenId }),
  });
  if (anulado.ok) return ok(null);
  if (anulado.error !== "CAJA_CERRADA_PARA_ANULAR") return err(anulado.error);
  const ingreso = dependencias.ingresoDeCaja;
  const salio = ingreso === undefined ? null : await ingreso.dondeSalio(tx, contexto, { pagoId });
  if (ingreso === undefined || salio === null) return err(anulado.error);
  const rechazar = (porque: ErrorDeDevolucion["porque"]) =>
    err({ error: "DEVOLUCION_EN_CAJA" as const, porque, ...salio });
  if (devolverEnCajaId === undefined) return rechazar("CAJA_CERRADA_PARA_ANULAR");
  if (!esUuid(devolverEnCajaId)) return rechazar("CAJA_NO_ENCONTRADA");
  const entro = await ingreso.devolverPago(tx, contexto, {
    cajaId: devolverEnCajaId,
    pagoId,
    importe: salio.efectivo,
    motivo,
  });
  return entro.ok ? ok(null) : rechazar(entro.error);
}

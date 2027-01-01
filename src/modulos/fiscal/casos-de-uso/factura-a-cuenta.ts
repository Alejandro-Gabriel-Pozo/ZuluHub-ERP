import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  claseDeComprobante,
  type OrigenDeComprobante,
  type TipoDeComprobante,
} from "../dominio/comprobante-emitido";
import { ORIGENES_QUE_SE_CARGAN } from "../dominio/importe-a-cuenta";

/** Por qué no se puede emitir a cuenta corriente: la deuda no se podría cargar. */
export type ErrorDeFacturaACuenta =
  | "CUENTA_CORRIENTE_SIN_CLIENTE"
  | "CUENTA_CORRIENTE_SIN_CUENTA"
  | "CUENTA_CORRIENTE_SUSPENDIDA"
  | "CUENTA_CORRIENTE_SIN_PERMISO";

/**
 * PUERTO que fiscal declara y la composición implementa con la cuenta corriente: se llama DENTRO de la transacción de la emisión, antes de crear el comprobante (nada llega a ARCA si falla). Si la empresa no usa
 * la carga de facturas a la cuenta, responde bien: «Cuenta Corriente» es solo la condición de venta.
 */
export type ReglaDeFacturaACuenta = Readonly<{
  exigir(
    contexto: ContextoOperativo,
    datos: Readonly<{ clienteId: string | null; sucursalId: SucursalId }>,
  ): Promise<Resultado<null, ErrorDeFacturaACuenta | "SUCURSAL_FUERA_DE_ALCANCE">>;
}>;

/**
 * Una factura a cuenta solo se emite si su deuda se puede cargar. Rige para las FACTURAS que dejan su propio cargo (a mano o de estadía; en las demás la deuda ya nace con la venta) con la condición de venta «cuenta corriente».
 * Las notas de crédito y de débito heredan esa condición pero no cargan nada ni llevan cliente elegido: no pasan por acá.
 */
export function exigirQueSeVayaADeber(
  tx: Readonly<{ facturaACuenta: ReglaDeFacturaACuenta }>,
  contexto: ContextoOperativo,
  comprobante: Readonly<{
    tipo: TipoDeComprobante;
    origen: OrigenDeComprobante;
    condicionDeVenta: readonly string[] | null;
  }>,
  clienteId: string | undefined,
  sucursalId: SucursalId,
): ReturnType<ReglaDeFacturaACuenta["exigir"]> {
  const dejaDeuda =
    claseDeComprobante(comprobante.tipo) === "FACTURA" &&
    ORIGENES_QUE_SE_CARGAN.includes(comprobante.origen.tipo) &&
    comprobante.condicionDeVenta?.includes("CUENTA_CORRIENTE") === true;
  if (!dejaDeuda) return Promise.resolve(ok(null));
  return tx.facturaACuenta.exigir(contexto, { clienteId: clienteId ?? null, sucursalId });
}

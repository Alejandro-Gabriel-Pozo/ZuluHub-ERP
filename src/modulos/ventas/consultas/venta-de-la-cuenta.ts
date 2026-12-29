import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { ImporteJson } from "../../../primitivas/dinero/importe";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../casos-de-uso/calculo";
import type { MesaDeLaCuenta } from "../casos-de-uso/puertos-de-mesa";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";

/**
 * «¿Entró el cobro de esta cuenta?» (DEC-VEN-165): lo que la pantalla de cobro pregunta al recargarse, para mostrar la venta que quedó registrada en vez de ofrecer cobrar de nuevo. Solo lee
 * (`ventas.ver`). `null` si no hay venta en pie: sin ticket, anulado, o de una sucursal que no es la de trabajo (otra empresa no existe).
 */
export type VentaDeLaCuenta = Readonly<{
  ticketId: string;
  ejemplarId: string;
  numero: number;
  estado: string;
  total: ImporteJson;
  cobros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
  /** Se cargó a la cuenta de un cliente o a una habitación: no entró plata a la caja. */
  aCuenta: boolean;
  /** El número de la habitación a la que se cargó, o `null`. */
  habitacion: string | null;
  /** Si la cuenta es de una mesa (entera o una parte): el aviso de antes de anular es el mismo que en «Tickets del día» (DEC-VEN-161). */
  mesa: MesaDeLaCuenta;
}>;

export type EntradaDeVentaDeLaCuenta = Readonly<{ cuentaId: string; sucursalDeTrabajo: string }>;

export async function ventaDeLaCuenta(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  alcance: "TODAS" | readonly SucursalId[],
  entrada: EntradaDeVentaDeLaCuenta,
  dependencias: DependenciasDeConsultasDeVentas,
): Promise<Resultado<VentaDeLaCuenta | null, ErrorDeAlcance | "IDENTIFICADOR_INVALIDO">> {
  if (!esUuid(entrada.cuentaId)) return err("IDENTIFICADOR_INVALIDO");
  const v = await tx.lecturasDeVentas.ventaDeLaCuenta(contexto.empresaId, entrada.cuentaId);
  if (v === null || v.estado === "ANULADO" || v.sucursalId !== entrada.sucursalDeTrabajo) {
    return ok(null);
  }
  const enAlcance = exigirSucursal(alcance, v.sucursalId as SucursalId);
  if (!enAlcance.ok) return enAlcance;
  const habitacion =
    v.cargadoAEstadiaId === null
      ? null
      : await dependencias.habitacionDelTicket?.datosEnTx(tx, contexto, v.cargadoAEstadiaId);
  return ok({
    ticketId: v.ticketId,
    ejemplarId: v.ejemplarId,
    numero: v.numero,
    estado: v.estado,
    total: { moneda: "ARS", monto: v.total },
    cobros: v.cobros,
    aCuenta: v.cargadoAParteId !== null || v.cargadoAEstadiaId !== null,
    habitacion: habitacion?.habitacion ?? null,
    mesa:
      (await dependencias.mesaDelTicket?.deLaCuentaEnTx(tx, contexto, entrada.cuentaId)) ?? null,
  });
}

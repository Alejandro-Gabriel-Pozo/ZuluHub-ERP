import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeVentas } from "./contrato";
import { facturabilidadAhora } from "./facturar-antes-de-cobrar";

/**
 * El permiso de facturar una venta a cuenta impaga (A-78, cita 3; A-111 C16), aparte de `comprobantes.emitir`. Error propio y no el rechazo del guard:
 * el aviso nombra ESTE permiso («Pedile a alguien con el permiso «…» que la facture.»). Lo exigen la emisión y `ticketParaFacturar`.
 */
export async function exigirPermisoDeFacturarSinCobrar(
  tx: Readonly<{ autorizacion: Pick<TxDeVentas["autorizacion"], "delActor"> }>,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
): Promise<Resultado<null, "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR">> {
  const permiso = await exigirAccion(reglas, "comprobantes.emitir_ventas_impagas", () =>
    tx.autorizacion.delActor(contexto),
  );
  return permiso.ok ? ok(null) : err("SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR");
}

/** Lo que pide `ticketParaFacturar`: que el ticket se facture ahora y, si es una venta a cuenta impaga, que la persona pueda. Falla cerrado: de cortesía o anulado, nunca. */
export async function exigirQueSePuedaFacturar(
  tx: Parameters<typeof facturabilidadAhora>[0] &
    Parameters<typeof exigirPermisoDeFacturarSinCobrar>[0],
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  ticket: Parameters<typeof facturabilidadAhora>[2],
): Promise<Resultado<null, "TICKET_NO_FACTURABLE" | "SIN_PERMISO_PARA_FACTURAR_SIN_COBRAR">> {
  const facturable = await facturabilidadAhora(tx, contexto, ticket);
  if (facturable === "NO") return err("TICKET_NO_FACTURABLE");
  return facturable === "SI" ? ok(null) : exigirPermisoDeFacturarSinCobrar(tx, contexto, reglas);
}

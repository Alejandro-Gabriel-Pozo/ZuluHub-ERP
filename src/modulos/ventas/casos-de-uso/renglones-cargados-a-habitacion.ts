import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import { esUuid, ticketId } from "../dominio/identificadores";
import { periodoDeLaFactura } from "../dominio/periodo-de-servicio";
import { renglonesDeLaFactura, type RenglonDeLaFactura } from "../dominio/renglones-de-la-factura";
import type { LecturasDeVentas } from "../persistencia/repositorio-de-lecturas";
import { DECLARACIONES_DE_CONSULTAS } from "../consultas/declaraciones";

export type TxDeRenglonesDeHabitacion = Readonly<{
  lecturasDeVentas: Pick<LecturasDeVentas, "ticketParaFacturar">;
  autorizacion: CargaDeAutorizacion;
}>;

export type TicketCargadoParaFacturar = Readonly<{
  ticketId: string;
  /** El total del ticket (texto decimal): lo que su cargo en la cuenta de la estadía tiene que decir. */
  total: string;
  renglones: readonly RenglonDeLaFactura[];
}>;

export type ErrorDeRenglonesDeHabitacion =
  | "IDENTIFICADOR_INVALIDO"
  | "TICKET_NO_FACTURABLE"
  | "PERIODO_NO_SOPORTADO"
  | ErrorDeAlcance
  | MotivoDeRechazo;

/**
 * Los renglones con los que se facturan los consumos cargados a la habitación de una estadía, para quien arma la factura de la estadía (lo usa la composición dentro de SU transacción). Solo lee.
 * Quien llama manda los tickets (los de los cargos de esa cuenta); acá se comprueba cada uno y ante cualquier duda no sale ninguno: es de la empresa, está EMITIDO (no anulado ni cobrado),
 * cargado a ESA estadía y en una sucursal del alcance de quien pide. Los renglones se arman con la misma regla que la factura de un ticket (`renglonesDeLaFactura`).
 * Guard: `ticketParaFacturar` (`ventas.ver`); emitir lo exige además fiscal.
 */
export async function renglonesDeTicketsCargadosEnTx(
  tx: TxDeRenglonesDeHabitacion,
  contexto: ContextoOperativo,
  entrada: Readonly<{
    estadiaId: string;
    ticketIds: readonly string[];
    /** El máximo de fiscal para la descripción de un renglón. */
    largoMaximoDeLaDescripcion: number;
  }>,
  reglas: ReglasDeEmpresa,
): Promise<Resultado<readonly TicketCargadoParaFacturar[], ErrorDeRenglonesDeHabitacion>> {
  const permiso = await exigirAccion(
    reglas,
    DECLARACIONES_DE_CONSULTAS.ticketParaFacturar.accion,
    () => tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const { estadiaId, ticketIds } = entrada;
  if (
    !esUuid(estadiaId) ||
    !ticketIds.every(esUuid) ||
    new Set(ticketIds).size !== ticketIds.length
  ) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const sucursales = await tx.autorizacion.sucursalesDelActor(contexto);
  const salida: TicketCargadoParaFacturar[] = [];
  for (const id of ticketIds) {
    const datos = await tx.lecturasDeVentas.ticketParaFacturar(contexto.empresaId, ticketId(id));
    if (
      datos === null ||
      datos.ticket.estado !== "EMITIDO" ||
      datos.ticket.cargadoAEstadiaId !== estadiaId
    ) {
      return err("TICKET_NO_FACTURABLE");
    }
    const alcance = exigirSucursal(sucursales, datos.ticket.sucursalId);
    if (!alcance.ok) return alcance;
    const periodo = periodoDeLaFactura(datos.renglones);
    if (!periodo.ok || periodo.valor !== null) return err("PERIODO_NO_SOPORTADO");
    salida.push({
      ticketId: id,
      total: datos.total,
      renglones: renglonesDeLaFactura(datos.renglones, entrada.largoMaximoDeLaDescripcion),
    });
  }
  return ok(salida);
}

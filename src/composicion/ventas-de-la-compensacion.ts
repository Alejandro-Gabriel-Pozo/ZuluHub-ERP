import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import type { VentasDeLaCompensacion } from "../modulos/cuenta_corriente/publico";
import {
  comprobantesEmitidosQueValen,
  comprobantesEnTramite,
  crearLecturasDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import { crearRepositoriosDeVentas } from "../modulos/ventas/publico";
import { armarTicketsConComprobanteCargado } from "./tickets-con-comprobante-cargado";

/**
 * Lo que compensar pregunta de las ventas (A-78): la composición es el único lugar donde se juntan ventas (qué comprobante facturó el ticket) y fiscal (si ARCA lo autorizó).
 * Solo lectura, sin autorizar (autoriza `compensarCuentas`), en la transacción serializable de la compensación: anular la factura a la vez no puede colarse.
 */
export function armarVentasDeLaCompensacion(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): VentasDeLaCompensacion {
  const ventas = crearRepositoriosDeVentas(db);
  const cargados = armarTicketsConComprobanteCargado(db);
  const comprobantes = crearLecturasDeComprobantes(db.withTables<FiscalDb>());
  return {
    async primeraSinFactura(empresa, ticketIds) {
      if (ticketIds.length === 0) return null;
      const aMano = await cargados.deLosTickets(empresa, ticketIds);
      const documentos = await ventas.documentos.vigentesDe(empresa, ticketIds);
      const comprobanteDe = new Map(
        documentos.map((d) => [d.ticketId as string, d.comprobanteId]),
      );
      const emitidos = await comprobantesEmitidosQueValen(comprobantes, empresa, [
        ...comprobanteDe.values(),
      ]);
      const falta = ticketIds.find(
        (id) => !aMano.has(id) && !emitidos.has(comprobanteDe.get(id) ?? ""),
      );
      if (falta === undefined) return null;
      const comprobante = comprobanteDe.get(falta);
      let situacion: "SIN_FACTURA" | "SIN_AUTORIZAR" | "NO_AUTORIZADA" = "SIN_FACTURA";
      if (comprobante !== undefined) {
        const enTramite = await comprobantesEnTramite(comprobantes, empresa, [comprobante]);
        situacion = enTramite.has(comprobante) ? "SIN_AUTORIZAR" : "NO_AUTORIZADA";
      }
      const [ticket] = await ventas.ticketsParaCuentas.paraMostrar(empresa, [falta]);
      // Un cargo de venta apunta a un ticket de la empresa: que no esté es una inconsistencia grave, no un caso de negocio.
      if (ticket === undefined) throw new Error(`el ticket ${falta} del cargo no existe`);
      return { ticketId: falta, numero: ticket.numero, situacion };
    },
  };
}

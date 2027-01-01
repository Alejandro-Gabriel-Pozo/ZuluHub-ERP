import type { ContextoOperativo } from "../../../contexto/contexto";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { ticketsConDevolucionQueImpide } from "../casos-de-uso/devolucion-que-impide-refacturar";
import { ticketSeFactura, ventaACuentaImpaga } from "../casos-de-uso/facturar-antes-de-cobrar";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { CursorDePendientes } from "../persistencia/repositorio-de-lecturas";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";

/**
 * La lectura paginada de «Pendientes de facturar» (E1 §3.3), aparte de `consultas.ts` por el tope de tamaño de archivo.
 */

/**
 * Lo que se descarta (ya facturado, devuelto) se sabe DESPUÉS de leer: se mira de a ventanas de tickets, con un número fijo de consultas por ventana, hasta llenar la página o agotar. El tope de trabajo por pedido
 * es `ventana × vueltas` (10.000 tickets); solo si hubiera más que esos sin nada pendiente, la página sale incompleta con `siguiente`, que sigue desde el último mirado.
 */
const TICKETS_POR_VENTANA = 500;
const MAXIMO_DE_VENTANAS = 20;
/** Fiscal contesta hasta 100 comprobantes por pregunta (`LIMITE_DE_IDS_DE_VIGENCIA`). */
const COMPROBANTES_POR_PREGUNTA = 100;

export type PendienteVista = Readonly<{
  fila: Awaited<
    ReturnType<TxDeConsultasDeVentas["lecturasDeVentas"]["pendientesDeFacturar"]>
  >[number];
  motivo: "SIN_COMPROBANTE" | "COMPROBANTE_ANULADO";
}>;

export async function reunirPendientes(
  tx: TxDeConsultasDeVentas,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeConsultasDeVentas,
  base: Readonly<{
    sucursales: readonly SucursalId[] | null;
    fechaDesde: string | null;
    fechaHasta: string | null;
    /** La perilla `facturar_antes_de_cobrar` de la empresa, ya leída: con ella entran también los EMITIDO. */
    conEmitidos: boolean;
  }>,
  entrada: Readonly<{
    despuesDe?: CursorDePendientes | undefined;
    motivo?: "SIN_COMPROBANTE" | "COMPROBANTE_ANULADO" | undefined;
  }>,
  limite: number,
): Promise<
  Resultado<
    Readonly<{ tickets: readonly PendienteVista[]; siguiente: CursorDePendientes | null }>,
    "FACTURACION_NO_DISPONIBLE"
  >
> {
  // «Facturado» lo decide fiscal (E1 §3.3): un ticket sin documento es SIN_COMPROBANTE; uno con documento entra solo si fiscal dice que ese
  // comprobante dejó de valer (COMPROBANTE_ANULADO); uno con comprobante vigente (también «Confirmando») no entra. Fiscal se consulta por
  // lote. Como el filtro se aplica DESPUÉS de leer, se leen ventanas hasta juntar `limite + 1` o agotar los tickets (ver arriba el tope):
  // si el tope corta, `siguiente` apunta al último ticket mirado y se sigue desde ahí.
  const juntados: PendienteVista[] = [];
  let cursor = entrada.despuesDe ?? null;
  let hayMas = false;
  for (let vuelta = 0; vuelta < MAXIMO_DE_VENTANAS; vuelta++) {
    const filas = await tx.lecturasDeVentas.pendientesDeFacturar(contexto.empresaId, {
      ...base,
      despuesDe: cursor,
      limite: TICKETS_POR_VENTANA,
    });
    const documentos = await tx.documentos.vigentesDe(
      contexto.empresaId,
      filas.map((f) => f.ticketId),
    );
    const documentoDe = new Map(documentos.map((d) => [d.ticketId as string, d]));
    // Un ticket con un cobro vinculado a un comprobante de venta cargado afuera y vigente ya está facturado (DEC-CVC-002): no está pendiente. Una sola consulta por página.
    const facturadosAfuera = await tx.ticketsConComprobanteCargado.deLosTickets(
      contexto.empresaId,
      filas.map((f) => f.ticketId),
    );
    const vigencia = new Map<string, boolean>();
    for (let desde = 0; desde < documentos.length; desde += COMPROBANTES_POR_PREGUNTA) {
      if (dependencias.facturador === undefined) return err("FACTURACION_NO_DISPONIBLE");
      const respuesta = await dependencias.facturador.vigenciaEnTx(
        tx,
        contexto,
        documentos.slice(desde, desde + COMPROBANTES_POR_PREGUNTA).map((d) => d.comprobanteId),
      );
      if (!respuesta.ok) return err("FACTURACION_NO_DISPONIBLE");
      for (const v of respuesta.valor) vigencia.set(v.comprobanteId, v.vigente);
    }
    // Con factura que ya no vale y devolución sin anular no se puede facturar: no se lista (la misma regla que la emisión, por lote).
    const conDevolucion = await ticketsConDevolucionQueImpide(
      tx,
      dependencias.facturador,
      contexto,
      documentos.filter((d) => vigencia.get(d.comprobanteId) === false).map((d) => d.ticketId),
    );
    if (!conDevolucion.ok) return err("FACTURACION_NO_DISPONIBLE");
    // Con la perilla apagada, de los EMITIDO solo entran las ventas a cuenta saldadas con plata o compensación.
    const emitidos = base.conEmitidos ? [] : filas.filter((f) => f.estado === "EMITIDO");
    const saldados =
      emitidos.length === 0
        ? null
        : await tx.saldadoDeVentas.deLosTickets(
            contexto.empresaId,
            emitidos.map((f) => f.ticketId),
          );
    for (const f of filas) {
      if (facturadosAfuera.has(f.ticketId) || conDevolucion.valor.has(f.ticketId)) continue;
      const documento = documentoDe.get(f.ticketId);
      // Una venta a cuenta impaga que ya se intentó facturar y no quedó (rechazada, descartada) sigue en la lista (A-78, cita 3, punto 6); sin intento, no.
      const saldado = saldados?.get(f.ticketId);
      const reintento = documento !== undefined && ventaACuentaImpaga(f.estado, saldado);
      if (!reintento && !ticketSeFactura(f.estado, base.conEmitidos, saldado)) continue;
      let motivo: "SIN_COMPROBANTE" | "COMPROBANTE_ANULADO";
      if (documento === undefined) {
        motivo = "SIN_COMPROBANTE";
      } else {
        const vale = vigencia.get(documento.comprobanteId);
        // El puntero apunta a fiscal por clave foránea: que fiscal no lo conozca es una inconsistencia grave, no «sin comprobante».
        if (vale === undefined) {
          throw new Error(
            `el comprobante ${documento.comprobanteId} del ticket ${f.ticketId} no figura en fiscal`,
          );
        }
        if (vale) continue;
        motivo = "COMPROBANTE_ANULADO";
      }
      if (entrada.motivo === undefined || entrada.motivo === motivo) {
        juntados.push({ fila: f, motivo });
      }
    }
    const ultimaMirada = filas[filas.length - 1];
    const quedan = filas.length === TICKETS_POR_VENTANA;
    if (ultimaMirada !== undefined) {
      cursor = {
        fechaNegocio: ultimaMirada.fechaNegocio,
        numero: ultimaMirada.numero,
        sucursalId: ultimaMirada.sucursalId,
      };
    }
    if (!quedan || juntados.length > limite) {
      hayMas = quedan;
      break;
    }
    hayMas = true;
  }
  const pagina = juntados.slice(0, limite);
  const ultimo = pagina[pagina.length - 1];
  const cortadoPorElTope = juntados.length <= limite && hayMas;
  const siguiente =
    juntados.length > limite && ultimo !== undefined
      ? {
          fechaNegocio: ultimo.fila.fechaNegocio,
          numero: ultimo.fila.numero,
          sucursalId: ultimo.fila.sucursalId,
        }
      : cortadoPorElTope
        ? cursor
        : null;
  return ok({ tickets: pagina, siguiente });
}

import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { empresaId } from "../../../primitivas/identificadores/marca";
import { reunirPendientes } from "./pendientes-de-facturar";
import type { DependenciasDeConsultasDeVentas, TxDeConsultasDeVentas } from "./contrato";

/**
 * «Pendientes de facturar» descarta los tickets con un cobro vinculado a un comprobante de venta cargado afuera (CVC-4a; DEC-CVC-002): salen de la lista mientras el vínculo está vigente y vuelven solos cuando deja de estarlo.
 * Con un tx de mentira: lo que se prueba acá es solo la regla de la consulta; la lectura real de los vínculos la prueba la integración.
 */

const EMPRESA = empresaId("11111111-1111-4111-8111-111111111111");
const contexto: ContextoOperativo = {
  tipo: "OPERATIVO",
  empresaId: EMPRESA,
  personaId: null,
  marcaDeEntrada: null,
  ahora: new Date("2026-12-01T15:00:00Z"),
};
const fila = (n: number) => ({
  ticketId: `00000000-0000-4000-8000-00000000000${String(n)}`,
  numero: n,
  estado: "COBRADO",
  fechaNegocio: "2026-12-01",
  sucursalId: "22222222-2222-4222-8222-222222222222",
});

function armar(facturadosAfuera: ReadonlySet<string>) {
  const deLosTickets = vi.fn(() => Promise.resolve(facturadosAfuera));
  const pendientesDeFacturar = vi.fn(() => Promise.resolve([fila(1), fila(2), fila(3)]));
  const tx = {
    lecturasDeVentas: { pendientesDeFacturar },
    documentos: { vigentesDe: () => Promise.resolve([]) },
    ticketsConComprobanteCargado: { deLosTickets },
  } as unknown as TxDeConsultasDeVentas;
  const base = { sucursales: null, fechaDesde: null, fechaHasta: null, conEmitidos: false };
  return {
    deLosTickets,
    pendientes: () =>
      reunirPendientes(tx, contexto, {} as DependenciasDeConsultasDeVentas, base, {}, 10),
  };
}

describe("pendientes de facturar y los comprobantes cargados afuera", () => {
  it("un ticket con un cobro vinculado a un comprobante cargado vigente no está pendiente; los demás sí", async () => {
    const { pendientes, deLosTickets } = armar(new Set([fila(2).ticketId]));
    const r = await pendientes();
    expect(r.ok && r.valor.tickets.map((t) => t.fila.ticketId)).toEqual([
      fila(1).ticketId,
      fila(3).ticketId,
    ]);
    // Una sola consulta por página, con los tickets de la página.
    expect(deLosTickets).toHaveBeenCalledTimes(1);
    expect(deLosTickets).toHaveBeenCalledWith(EMPRESA, [
      fila(1).ticketId,
      fila(2).ticketId,
      fila(3).ticketId,
    ]);
  });

  it("al anular el comprobante o desvincular el cobro (ya no hay vínculo vigente) el ticket vuelve a estar pendiente", async () => {
    const { pendientes } = armar(new Set());
    const r = await pendientes();
    expect(r.ok && r.valor.tickets).toHaveLength(3);
    expect(r.ok && r.valor.tickets.every((t) => t.motivo === "SIN_COMPROBANTE")).toBe(true);
  });
});

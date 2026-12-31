import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import type {
  FacturaDeUnCobro,
  FormaDeSaldado,
  VentaDeUnCobro,
  VentasDeLosCobros,
} from "../modulos/caja/publico";
import {
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  crearRepositorioDeComprobantesACuenta,
} from "../modulos/cuenta_corriente/publico";
import {
  crearLecturasDeComprobantes,
  facturasVigentesDeComprobantes,
  type FiscalDb,
} from "../modulos/fiscal/publico";
import {
  crearLecturaDeFacturasCargadas,
  type FacturaCargadaDeUnOrigen,
  type VentaSinEmisionDb,
} from "../modulos/venta_sin_emision/publico";
import {
  crearLecturaDeTicketsParaCaja,
  type TicketParaLaPlanillaDeCobros,
  type VentasDb,
  saldadosParaMostrar,
  type SaldadoParaMostrar,
} from "../modulos/ventas/publico";
import { importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { ticketsDeLasCobranzasACuenta } from "./origenes-de-cobros";

/** El origen de un cobro de ticket: el id es el de su cobranza (`cobro.origen_tipo`). */
const ORIGEN_DEL_COBRO_DE_TICKET = "ventas.cobranza_de_ticket";

type Tx = Parameters<typeof ticketsDeLasCobranzasACuenta>[0] &
  Readonly<{
    lecturasDeVentas: Readonly<{
      ticketsPorCobranzaDelContexto(
        cobranzas: readonly string[],
      ): Promise<readonly Readonly<{ cobranzaId: string; ticketId: string }>[]>;
    }>;
    facturasDeLosTickets: ReturnType<typeof armarFacturasDeLosTickets>;
    saldadoDeVentas: Parameters<typeof saldadosParaMostrar>[0]["saldadoDeVentas"];
  }>;

/** Las formas con las que se saldó, con plata primero (el orden en que las nombra «Tickets del día»). */
const formasDe = (s: SaldadoParaMostrar | undefined): readonly FormaDeSaldado[] => {
  if (s === undefined) return [];
  const partes = [
    ["COBRADO", s.cobrado.monto],
    ["NOTA_DE_CREDITO", s.notaDeCredito.monto],
    ["COMPENSACION", s.compensado.monto],
  ] as const;
  return partes.flatMap(([forma, monto]) => (monto === "0.00" ? [] : [forma]));
};

const cargada = (f: FacturaCargadaDeUnOrigen): FacturaDeUnCobro => ({
  tipo: f.tipo,
  puntoDeVentaNumero: f.puntoDeVentaNumero,
  numero: String(f.numero),
  estado: f.estado,
  origen: "CARGADA",
});

/**
 * Las lecturas de una sola transacción con las que se identifica cada cobro: sus tickets, las facturas del sistema vigentes de esos tickets y las
 * cargadas (vinculadas al cobro, o que incluyen el ticket a cuenta). Va en `TxDeApp`, sobre la misma conexión.
 */
export function armarFacturasDeLosTickets(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
) {
  const fiscal = db.withTables<FiscalDb>();
  return {
    tickets: crearLecturaDeTicketsParaCaja(db.withTables<VentasDb>()),
    cargadas: crearLecturaDeFacturasCargadas(db.withTables<VentaSinEmisionDb>()),
    aCuenta: crearRepositorioDeComprobantesACuenta(db),
    delSistema: (
      empresa: Parameters<typeof facturasVigentesDeComprobantes>[2],
      ids: readonly string[],
    ) => facturasVigentesDeComprobantes(fiscal, crearLecturasDeComprobantes(fiscal), empresa, ids),
  };
}

export const ventasDeLosCobrosDeLaComposicion: VentasDeLosCobros = {
  async deLosCobros(transaccion, empresaId, cobros) {
    const tx = transaccion as Partial<Tx>;
    if (
      tx.facturasDeLosTickets === undefined ||
      tx.lecturasDeVentas === undefined ||
      tx.saldadoDeVentas === undefined
    ) {
      throw new Error("la planilla de cobros se armó sin las lecturas de ventas y facturas");
    }
    const lecturas = tx.facturasDeLosTickets;

    // Qué tickets toca cada cobro: el suyo o, si fue una cobranza a cuenta, los que saldó.
    const deTicket = cobros.filter((c) => c.origen.tipo === ORIGEN_DEL_COBRO_DE_TICKET);
    const porCobranza = new Map(
      (
        await tx.lecturasDeVentas.ticketsPorCobranzaDelContexto(deTicket.map((c) => c.origen.id))
      ).map((t) => [t.cobranzaId, t.ticketId]),
    );
    const porIngreso = await ticketsDeLasCobranzasACuenta(
      tx as Tx,
      empresaId,
      cobros
        .filter((c) => c.origen.tipo === ORIGEN_DE_LA_COBRANZA_A_CUENTA)
        .map((c) => c.origen.id),
    );
    const idsDe = (c: (typeof cobros)[number]): readonly string[] => {
      if (c.origen.tipo === ORIGEN_DEL_COBRO_DE_TICKET) {
        const id = porCobranza.get(c.origen.id);
        return id === undefined ? [] : [id];
      }
      return porIngreso.get(c.origen.id) ?? [];
    };
    const ticketIds = [...new Set(cobros.flatMap(idsDe))];

    const tickets = new Map(
      (await lecturas.tickets.deLosTickets(empresaId, ticketIds)).map((t) => [t.id, t]),
    );
    // La misma regla que «Tickets del día»: una venta a cuenta sigue EMITIDA aunque ya esté saldada.
    const saldados = await saldadosParaMostrar(
      { saldadoDeVentas: tx.saldadoDeVentas },
      { empresaId } as Parameters<typeof saldadosParaMostrar>[1],
      [...tickets.values()].map((t) => ({ ticketId: t.id, estado: t.estado })),
    );
    const delSistema = new Map(
      (
        await lecturas.delSistema(
          empresaId,
          [...tickets.values()].flatMap((t) => t.comprobanteIds),
        )
      ).map((f) => [f.id, f]),
    );
    const incluidos = await lecturas.aCuenta.facturaCargadaDeLosTickets(empresaId, ticketIds);
    const porId = new Map(
      (await lecturas.cargadas.porIds(empresaId, [...new Set(incluidos.values())])).map((f) => [
        f.comprobanteId,
        f,
      ]),
    );
    const vinculadas = await lecturas.cargadas.deLosCobros(
      empresaId,
      cobros.map((c) => c.cobroId),
    );

    const facturasDe = (cobroId: string, suyos: readonly TicketParaLaPlanillaDeCobros[]) => {
      // Cada comprobante una sola vez, aunque se llegue a él por el cobro y por el ticket.
      const facturas = new Map<string, FacturaDeUnCobro>();
      for (const t of suyos) {
        for (const id of t.comprobanteIds) {
          const f = delSistema.get(id);
          if (f === undefined) continue;
          facturas.set(id, {
            tipo: f.tipo,
            puntoDeVentaNumero: f.puntoDeVentaNumero,
            numero: f.numero === null ? null : f.numero.toString(),
            estado: f.estado,
            origen: "SISTEMA",
          });
        }
        const incluido = porId.get(incluidos.get(t.id) ?? "");
        if (incluido !== undefined) facturas.set(incluido.comprobanteId, cargada(incluido));
      }
      for (const f of vinculadas) {
        if (f.origenId === cobroId) facturas.set(f.comprobanteId, cargada(f));
      }
      return [...facturas.values()];
    };

    return new Map(
      cobros.map((c): [string, VentaDeUnCobro] => {
        const suyos = idsDe(c)
          .flatMap((id) => tickets.get(id) ?? [])
          .sort((a, b) => a.numero - b.numero);
        return [
          c.cobroId,
          {
            tickets: suyos.map((t) => ({
              id: t.id,
              numero: t.numero,
              estado: t.estado,
              saldadoCon: formasDe(saldados.get(t.id)),
              total: importeDesdeTexto(ARS, t.total),
            })),
            facturas: facturasDe(c.cobroId, suyos),
          },
        ];
      }),
    );
  },
};

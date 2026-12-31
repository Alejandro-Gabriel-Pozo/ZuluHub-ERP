import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeDesdeJson } from "../../../primitivas/dinero/importe";
import type { TxDeReservas } from "../casos-de-uso/contrato";
import { todosLosCobrosDeLaEstadiaEnTx, type CobroDeSena } from "./cobros-en-tx";

/**
 * QUÉ SEÑA SE PUEDE FACTURAR, en un solo lugar: lo usan «Pendientes de facturar», la pantalla y la emisión. La base factura solo lo cobrado ENTERO (0303) y nunca una seña con devoluciones (0310);
 * acá se dice antes y con motivo. Una reserva cancelada tampoco: qué se hace con esa seña lo decide el negocio. DENTRO de la transacción de quien llama; sin guard (lo exige quien llama).
 */
export type SituacionDeLaSena =
  | Readonly<{ tipo: "FACTURABLE"; cobro: CobroDeSena }>
  /** No existe, es de otra sucursal, no es una seña o se anuló. */
  | Readonly<{ tipo: "NO_ESTA" }>
  | Readonly<{ tipo: "RESERVA_CANCELADA" }>
  /** Se devolvió o se retuvo plata: lo que queda no es lo cobrado. */
  | Readonly<{ tipo: "CON_DEVOLUCIONES" }>;

type TxDeSenas = Pick<TxDeReservas, "estadias" | "cobrosDeEstadia" | "movimientosDeDinero">;
type Donde = Readonly<{ estadiaId: string; sucursalId: string }>;

async function situacionesEnTx(
  tx: TxDeSenas,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<ReadonlyMap<string, SituacionDeLaSena>> {
  const cobros = (await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, dato)) ?? [];
  const senas = cobros.filter((c) => c.tipo === "SENA" && !c.anulado);
  if (senas.length === 0) return new Map();
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  const cancelada = estadia?.estado === "CANCELADA";
  return new Map(
    senas.map((c): [string, SituacionDeLaSena] => {
      if (cancelada) return [c.cobroId, { tipo: "RESERVA_CANCELADA" }];
      const tocada =
        importeDesdeJson(c.devuelto).unidades > 0n || importeDesdeJson(c.retenido).unidades > 0n;
      return [c.cobroId, tocada ? { tipo: "CON_DEVOLUCIONES" } : { tipo: "FACTURABLE", cobro: c }];
    }),
  );
}

export async function situacionDeLaSenaEnTx(
  tx: TxDeSenas,
  contexto: ContextoOperativo,
  dato: Donde & Readonly<{ cobroId: string }>,
): Promise<SituacionDeLaSena> {
  return (await situacionesEnTx(tx, contexto, dato)).get(dato.cobroId) ?? { tipo: "NO_ESTA" };
}

export async function senasFacturablesEnTx(
  tx: TxDeSenas,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroDeSena[]> {
  return [...(await situacionesEnTx(tx, contexto, dato)).values()].flatMap((s) =>
    s.tipo === "FACTURABLE" ? [s.cobro] : [],
  );
}

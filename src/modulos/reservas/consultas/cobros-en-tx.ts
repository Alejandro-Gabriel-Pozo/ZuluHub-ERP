import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import type { TxDeReservas } from "../casos-de-uso/contrato";

/** Un cobro de seña de una estadía, como lo lee quien factura. */
export type CobroDeSena = Readonly<{
  cobroId: string;
  estadiaId: string;
  /** `null` en una estadía suelta. */
  reservaId: string | null;
  ingresoId: string;
  asientoId: string;
  total: ImporteJson;
  clienteId: string;
  sucursalId: string;
  creadoEn: Date;
  /** Las fechas de la estadía (`AAAA-MM-DD`): el período del servicio de su factura. */
  entrada: string;
  salida: string;
}>;

/** Un cobro con lo que dice si todavía se puede anular. */
export type CobroConEstado = CobroDeSena & Readonly<{ anulado: boolean; cajaCerrada: boolean }>;

type TxDeLecturaDeCobros = Pick<
  TxDeReservas,
  "estadias" | "cobrosDeEstadia" | "movimientosDeDinero"
>;
type Donde = Readonly<{ estadiaId: string; sucursalId: string }>;

/**
 * Los cobros de seña VIGENTES de una estadía (los anulados no están: quien factura no puede contar plata anulada), DENTRO de la transacción de quien los lee: acá no hay guard (lo exige quien llama);
 * sí el filtro por empresa y la sucursal. `null`: la estadía no existe en la empresa o es de otra sucursal.
 */
export async function cobrosDeSenaDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroDeSena[] | null> {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, dato);
  return todos === null
    ? null
    : todos
        .filter((c) => !c.anulado)
        .map(
          ({
            cobroId,
            estadiaId,
            reservaId,
            ingresoId,
            asientoId,
            total,
            clienteId,
            sucursalId,
            creadoEn,
            entrada,
            salida,
          }) => ({
            cobroId,
            estadiaId,
            reservaId,
            ingresoId,
            asientoId,
            total,
            clienteId,
            sucursalId,
            creadoEn,
            entrada,
            salida,
          }),
        );
}

/** Todos, también los anulados (con `anulado`): es para mostrar la historia de la cuenta, no para sumar plata. */
export async function todosLosCobrosDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroConEstado[] | null> {
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const cobros = await tx.cobrosDeEstadia.deLaEstadia(contexto.empresaId, estadia.id);
  const leidos: CobroConEstado[] = [];
  for (const c of cobros) {
    const ingreso = await tx.movimientosDeDinero.obtener(contexto.empresaId, c.ingresoId);
    if (ingreso === null) throw new Error("un cobro sin su ingreso de dinero");
    leidos.push({
      cobroId: c.id,
      estadiaId: c.estadiaId,
      reservaId: estadia.reservaId,
      ingresoId: c.ingresoId,
      asientoId: c.asientoId,
      total: importeAJson(ingreso.importe),
      clienteId: c.clienteId,
      sucursalId: c.sucursalId,
      creadoEn: c.cobradoEn,
      entrada: estadia.entrada,
      salida: estadia.salida,
      anulado: c.anulado,
      cajaCerrada: c.cajaCerrada,
    });
  }
  return leidos;
}

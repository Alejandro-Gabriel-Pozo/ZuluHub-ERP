import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  importeDesdeJson,
  restar,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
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

/** Un cobro con su historia: si se anuló y cuánto se devolvió. */
export type CobroDeSenaConHistoria = CobroDeSena &
  Readonly<{ anulado: boolean; devuelto: ImporteJson }>;

const soloElCobro = (c: CobroDeSenaConHistoria): CobroDeSena => ({
  cobroId: c.cobroId,
  estadiaId: c.estadiaId,
  reservaId: c.reservaId,
  ingresoId: c.ingresoId,
  asientoId: c.asientoId,
  total: c.total,
  clienteId: c.clienteId,
  sucursalId: c.sucursalId,
  creadoEn: c.creadoEn,
  entrada: c.entrada,
  salida: c.salida,
});

type TxDeLecturaDeCobros = Pick<
  TxDeReservas,
  "estadias" | "cobrosDeEstadia" | "movimientosDeDinero"
>;
type Donde = Readonly<{ estadiaId: string; sucursalId: string }>;

/**
 * Los cobros de seña VIGENTES de una estadía, por lo que de ellos SIGUE cobrado (quien factura no puede contar plata anulada ni devuelta), DENTRO de la transacción de quien los lee: acá no hay
 * guard (lo exige quien llama); sí el filtro por empresa y la sucursal. `null`: la estadía no existe en la empresa o es de otra sucursal.
 */
export async function cobrosDeSenaDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroDeSena[] | null> {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, dato);
  if (todos === null) return null;
  return todos
    .filter((c) => !c.anulado)
    .map((c) => ({ ...soloElCobro(c), total: loQueSigueCobrado(c) }))
    .filter((c) => importeDesdeJson(c.total).unidades > 0n);
}

/** Lo cobrado menos lo devuelto. */
export const loQueSigueCobrado = (
  c: Readonly<{ total: ImporteJson; devuelto: ImporteJson }>,
): ImporteJson => importeAJson(restar(importeDesdeJson(c.total), importeDesdeJson(c.devuelto)));

/** Todos, también los anulados y los devueltos (`total` es lo que se cobró): es para mostrar la historia de la cuenta, no para sumar plata. */
export async function todosLosCobrosDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroDeSenaConHistoria[] | null> {
  const estadia = await tx.estadias.porId(contexto.empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const cobros = await tx.cobrosDeEstadia.deLaEstadia(contexto.empresaId, estadia.id);
  const devoluciones = await tx.cobrosDeEstadia.devolucionesDeLaEstadia(
    contexto.empresaId,
    estadia.id,
  );
  const leidos: CobroDeSenaConHistoria[] = [];
  for (const c of cobros) {
    const ingreso = await tx.movimientosDeDinero.obtener(contexto.empresaId, c.ingresoId);
    if (ingreso === null) throw new Error("un cobro sin su ingreso de dinero");
    let devuelto = importeCero(ingreso.importe.moneda);
    for (const d of devoluciones.filter((x) => x.cobroId === c.id)) {
      const salida = await tx.movimientosDeDinero.obtener(
        contexto.empresaId,
        d.movimientoDeDineroId,
      );
      if (salida === null) throw new Error("una devolución sin su salida de dinero");
      devuelto = sumar(devuelto, salida.importe);
    }
    leidos.push({
      devuelto: importeAJson(devuelto),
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
    });
  }
  return leidos;
}

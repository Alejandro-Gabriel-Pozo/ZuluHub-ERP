import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  importeDesdeJson,
  importeDesdeTexto,
  restar,
  sumar,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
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
  Readonly<{
    anulado: boolean;
    cajaCerrada: boolean;
    devuelto: ImporteJson;
    /** Lo retenido como penalidad y vigente (0312): ya no es plata del cliente. */
    retenido: ImporteJson;
    /** Lo dejado a favor del cliente y vigente: sigue siendo suyo, pero ya no está pendiente ni se devuelve. */
    aFavor: ImporteJson;
    /** Parte de lo que sigue cobrado ya se descontó (de una factura o una deuda): ni se devuelve ni se anula. */
    descontado: boolean;
    tipo: "SENA" | "PAGO";
  }>;

const soloElCobro = (c: CobroDeSena): CobroDeSena => ({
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
 * Todo lo que SIGUE cobrado de una estadía, señas y pagos (sin lo anulado ni lo devuelto), DENTRO de la transacción de quien lee: acá no hay guard (lo exige quien llama); sí el filtro por
 * empresa y la sucursal. `null`: la estadía no existe en la empresa o es de otra sucursal. Es para saber lo que falta pagar.
 */
export async function cobrosVigentesDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly (CobroDeSena & Readonly<{ tipo: "SENA" | "PAGO" }>)[] | null> {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, dato);
  if (todos === null) return null;
  return todos
    .filter((c) => !c.anulado)
    .map((c) => ({ ...soloElCobro(c), total: loQueSigueCobrado(c), tipo: c.tipo }))
    .filter((c) => importeDesdeJson(c.total).unidades > 0n);
}

/** Las SEÑAS que siguen cobradas: lo que lee quien factura. Un pago de la estadía no es una seña (0311). */
export async function cobrosDeSenaDeLaEstadiaEnTx(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  dato: Donde,
): Promise<readonly CobroDeSena[] | null> {
  const vigentes = await cobrosVigentesDeLaEstadiaEnTx(tx, contexto, dato);
  if (vigentes === null) return null;
  return vigentes.filter((c) => c.tipo === "SENA").map(soloElCobro);
}

/** Lo cobrado menos lo devuelto y lo retenido. */
export const loQueSigueCobrado = (
  c: Readonly<{ total: ImporteJson; devuelto: ImporteJson; retenido: ImporteJson }>,
): ImporteJson =>
  importeAJson(
    restar(
      restar(importeDesdeJson(c.total), importeDesdeJson(c.devuelto)),
      importeDesdeJson(c.retenido),
    ),
  );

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
  const resoluciones = (
    await tx.cobrosDeEstadia.resolucionesDeLaEstadia(contexto.empresaId, estadia.id)
  ).filter((r) => !r.anulada);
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
    const resuelto = (tipo: "RETENCION" | "A_FAVOR") =>
      resoluciones
        .filter((r) => r.cobroId === c.id && r.tipo === tipo)
        .reduce(
          (suma, r) => sumar(suma, importeDesdeTexto(ingreso.importe.moneda, r.importe)),
          importeCero(ingreso.importe.moneda),
        );
    const retenido = resuelto("RETENCION");
    leidos.push({
      devuelto: importeAJson(devuelto),
      retenido: importeAJson(retenido),
      aFavor: importeAJson(resuelto("A_FAVOR")),
      descontado:
        !c.anulado &&
        restar(
          restar(restar(ingreso.importe, devuelto), retenido),
          importeDesdeTexto(devuelto.moneda, c.libreEnLaCuenta),
        ).unidades > 0n,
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
      tipo: c.tipo,
    });
  }
  return leidos;
}

/** ¿El cobro tiene parte ya descontada? Para rechazar antes de tocar la caja; la base lo frena igual por el tope del saldo. */
export async function estaDescontado(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  estadia: Readonly<{ id: string; sucursalId: string }>,
  cobroId: string,
): Promise<boolean> {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: estadia.id,
    sucursalId: estadia.sucursalId,
  });
  return (todos ?? []).some((c) => c.cobroId === cobroId && c.descontado);
}

/** ¿Queda plata de una seña sin usar en la cuenta del cliente? En una estadía cancelada o no presentada es la seña «Pendiente de resolver». Se deriva: no hay un estado guardado. */
export async function haySenaSinResolver(
  tx: Pick<TxDeReservas, "cobrosDeEstadia">,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<boolean> {
  const cobros = await tx.cobrosDeEstadia.deLaEstadia(contexto.empresaId, estadiaId);
  const resoluciones = await tx.cobrosDeEstadia.resolucionesDeLaEstadia(
    contexto.empresaId,
    estadiaId,
  );
  return cobros.some((c) => {
    if (c.anulado || c.tipo !== "SENA") return false;
    const aFavor = resoluciones
      .filter((r) => !r.anulada && r.cobroId === c.id && r.tipo === "A_FAVOR")
      .reduce((suma, r) => sumar(suma, importeDesdeTexto(ARS, r.importe)), importeCero(ARS));
    return restar(importeDesdeTexto(ARS, c.libreEnLaCuenta), aFavor).unidades > 0n;
  });
}

/** ¿La estadía tiene alguna retención o «a favor» vigente? Se anulan desde su cuenta: tiene que seguir teniendo acceso. */
export async function haySenaResuelta(
  tx: Pick<TxDeReservas, "cobrosDeEstadia">,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<boolean> {
  const todas = await tx.cobrosDeEstadia.resolucionesDeLaEstadia(contexto.empresaId, estadiaId);
  return todas.some((r) => !r.anulada);
}

/** ¿El cobro tiene una retención o un «a favor» vigente? Con eso no se anula. */
export async function tieneResolucion(
  tx: Pick<TxDeReservas, "cobrosDeEstadia">,
  contexto: ContextoOperativo,
  estadiaId: string,
  cobroId: string,
): Promise<boolean> {
  const todas = await tx.cobrosDeEstadia.resolucionesDeLaEstadia(contexto.empresaId, estadiaId);
  return todas.some((r) => !r.anulada && r.cobroId === cobroId);
}

/** ¿Lo pedido toca plata que se dejó a favor del cliente? Sin nada a favor, el tope de siempre lo dicen Caja y el libro. */
export async function superaLoQueSePuedeDevolver(
  tx: TxDeLecturaDeCobros,
  contexto: ContextoOperativo,
  estadia: Readonly<{ id: string; sucursalId: string }>,
  cobroId: string,
  importe: ImporteJson,
): Promise<boolean> {
  const todos = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: estadia.id,
    sucursalId: estadia.sucursalId,
  });
  const cobro = (todos ?? []).find((c) => c.cobroId === cobroId);
  if (cobro === undefined || importeDesdeJson(cobro.aFavor).unidades === 0n) return false;
  const disponible = restar(
    importeDesdeJson(loQueSigueCobrado(cobro)),
    importeDesdeJson(cobro.aFavor),
  );
  return importeDesdeJson(importe).unidades > disponible.unidades;
}

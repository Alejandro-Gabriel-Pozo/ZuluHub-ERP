import type { AltaDeFacturaDeRetencion } from "../persistencia/repositorio-de-facturas-de-retencion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { nochesSinPrecio, saldoDeLaEstadia } from "../dominio/precio-pactado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { cargosPorFacturar } from "../dominio/cargos-por-facturar";
import type { Cargo } from "../persistencia/repositorio-de-cuenta";
import type { AltaDeFacturacionDeEstadia } from "../persistencia/repositorio-de-facturacion";
import type { AltaDeFacturaDeSena } from "../persistencia/repositorio-de-senas";
import type { TxDeReservas } from "./contrato";

/**
 * Lo que Reservas presta a quien factura una estadía, DENTRO de su transacción. Sin guard (lo exige quien llama); sí el filtro por empresa y sucursal. Va junto a `habitacionPorNocheEnTx`.
 */
export type TxDeFacturacionDeEstadia = Pick<
  TxDeReservas,
  "estadias" | "cuentasDeEstadia" | "facturacionDeEstadia" | "renglonesPactados"
>;

export type CargosAFacturar = Readonly<{
  cuentaId: string;
  entrada: string;
  salida: string;
  /** Los cargos vivos (ni inversos ni anulados) que no están en ninguna factura que siga valiendo. */
  pendientes: readonly Cargo[];
  /** El cliente de la estadía: el responsable de la cuenta y, si no tiene, el de la estadía. */
  clienteParteId: string | null;
  /** La operación entera (lo cargado, facturado o no, más las noches sin pasar), sin descontar cobros: es lo que se mira para el tope de consumidor final. */
  totalDeLaEstadia: string;
}>;

/**
 * Los cargos por facturar de la estadía, con la cuenta tomada `FOR UPDATE`: dos que facturan a la vez se ponen en fila sobre ella. `null`: la estadía no existe en la empresa, es de otra
 * sucursal o todavía no tiene cuenta.
 */
export async function cargosAFacturarEnTx(
  tx: TxDeFacturacionDeEstadia,
  contexto: ContextoOperativo,
  dato: Readonly<{ estadiaId: string; sucursalId: string }>,
): Promise<CargosAFacturar | null> {
  const { empresaId } = contexto;
  const estadia = await tx.estadias.porId(empresaId, dato.estadiaId);
  if (estadia === null || estadia.sucursalId !== dato.sucursalId) return null;
  const principal = await tx.cuentasDeEstadia.principalDe(empresaId, estadia.id);
  if (principal === null) return null;
  const cuenta = await tx.cuentasDeEstadia.bloquear(empresaId, principal.id);
  if (cuenta === null) return null;
  const facturados = await tx.facturacionDeEstadia.cargosConFactura(empresaId, cuenta.id);
  const cargos = await tx.cuentasDeEstadia.cargos(empresaId, cuenta.id);
  const renglones = await tx.renglonesPactados.vigentes(empresaId, estadia.id);
  return {
    cuentaId: cuenta.id,
    clienteParteId: cuenta.responsableParteId ?? estadia.parteId,
    totalDeLaEstadia: saldoDeLaEstadia(
      await tx.cuentasDeEstadia.sumaDeLosCargos(empresaId, cuenta.id),
      renglones.filter((r) => r.liquidacionId === null),
    ),
    entrada: estadia.entrada,
    salida: estadia.salida,
    pendientes: cargosPorFacturar(cargos, estadia.id, facturados),
  };
}

/** A quién se le factura una estadía: el responsable de su cuenta o, sin eso (todavía sin cuenta), el cliente de la estadía. */
export async function clienteDeLaEstadiaEnTx(
  tx: TxDeFacturacionDeEstadia,
  { empresaId }: ContextoOperativo,
  estadiaId: string,
): Promise<string | null> {
  const estadia = await tx.estadias.porId(empresaId, estadiaId);
  if (estadia === null) return null;
  const principal = await tx.cuentasDeEstadia.principalDe(empresaId, estadia.id);
  return principal?.responsableParteId ?? estadia.parteId;
}

/**
 * Lo que de la estadía todavía no está en ninguna factura de estadía: los cargos por facturar (con la cuenta tomada) y las noches pactadas sin pasar. No descuenta las señas facturadas.
 */
export async function porFacturarDeLaEstadiaEnTx(
  tx: TxDeFacturacionDeEstadia,
  contexto: ContextoOperativo,
  dato: Readonly<{ estadiaId: string; sucursalId: string }>,
): Promise<string> {
  const cuenta = await cargosAFacturarEnTx(tx, contexto, dato);
  const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, dato.estadiaId);
  return saldoDeLaEstadia("0.00", [
    ...(cuenta?.pendientes ?? []),
    ...renglones.filter((r) => r.liquidacionId === null),
  ]);
}

/** Las noches pactadas que todavía no pasaron a la cuenta: qué producto es cada una y por cuánto. Ya se sabe que se van a poder facturar. */
export async function nochesSinPasarEnTx(
  tx: Pick<TxDeFacturacionDeEstadia, "renglonesPactados">,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<readonly Readonly<{ productoId: string; importe: string }>[]> {
  return (await tx.renglonesPactados.vigentes(contexto.empresaId, estadiaId))
    .filter((r) => r.liquidacionId === null)
    .map((r) => ({ productoId: r.productoId, importe: r.importe }));
}

/** Los comprobantes de la estadía que siguen valiendo. */
export function comprobantesDeLaEstadiaEnTx(
  tx: Pick<TxDeFacturacionDeEstadia, "facturacionDeEstadia">,
  contexto: ContextoOperativo,
  estadiaId: string,
): Promise<readonly string[]> {
  return tx.facturacionDeEstadia.comprobantesDeLaEstadia(contexto.empresaId, estadiaId);
}

/** Las noches de la estadía sin precio cargado; ninguna en una cancelada o que no se presentó. */
export async function nochesSinPrecioDeLaEstadiaEnTx(
  tx: Pick<TxDeFacturacionDeEstadia, "renglonesPactados">,
  contexto: ContextoOperativo,
  estadia: Readonly<{ id: string; estado: string; entrada: string; salida: string }>,
): Promise<readonly string[]> {
  if (estadia.estado === "CANCELADA" || estadia.estado === "NO_SHOW") return [];
  const renglones = await tx.renglonesPactados.vigentes(contexto.empresaId, estadia.id);
  return nochesSinPrecio(
    estadia.entrada as FechaCivil,
    estadia.salida as FechaCivil,
    renglones.map((r) => r.noche),
  );
}

/** La facturación ya hecha con esa clave, o `null`. */
export function facturacionDeEstadiaEnTx(
  tx: Pick<TxDeFacturacionDeEstadia, "facturacionDeEstadia">,
  contexto: ContextoOperativo,
  id: string,
) {
  return tx.facturacionDeEstadia.porId(contexto.empresaId, id);
}

/** Anota la factura y sus cargos, en la misma transacción en la que se emitió. */
export function registrarFacturacionDeEstadiaEnTx(
  tx: Pick<TxDeFacturacionDeEstadia, "facturacionDeEstadia">,
  contexto: ContextoOperativo,
  alta: AltaDeFacturacionDeEstadia,
): Promise<void> {
  return tx.facturacionDeEstadia.insertar(contexto.empresaId, alta);
}

/** Las señas de la estadía con lo facturado y lo ya descontado de cada una. */
export function senasDeLaEstadiaEnTx(
  tx: Pick<TxDeReservas, "senasFacturadas">,
  contexto: ContextoOperativo,
  estadiaId: string,
) {
  return tx.senasFacturadas.deLaEstadia(contexto.empresaId, estadiaId);
}

/** La factura de seña ya hecha con esa clave, o `null`. */
export function facturaDeSenaEnTx(
  tx: Pick<TxDeReservas, "senasFacturadas">,
  contexto: ContextoOperativo,
  id: string,
) {
  return tx.senasFacturadas.porId(contexto.empresaId, id);
}

/** Anota la factura de una seña, en la misma transacción en la que se emitió. */
export function registrarFacturaDeSenaEnTx(
  tx: Pick<TxDeReservas, "senasFacturadas">,
  contexto: ContextoOperativo,
  alta: AltaDeFacturaDeSena,
): Promise<void> {
  return tx.senasFacturadas.insertar(contexto.empresaId, alta);
}

/** Las retenciones vigentes de la estadía, con si ya se facturaron. */
export function retencionesDeLaEstadiaEnTx(
  tx: Pick<TxDeReservas, "retencionesFacturadas">,
  contexto: ContextoOperativo,
  estadiaId: string,
) {
  return tx.retencionesFacturadas.deLaEstadia(contexto.empresaId, estadiaId);
}

/** La factura de retención ya hecha con esa clave, o `null`. */
export function facturaDeRetencionEnTx(
  tx: Pick<TxDeReservas, "retencionesFacturadas">,
  contexto: ContextoOperativo,
  id: string,
) {
  return tx.retencionesFacturadas.porId(contexto.empresaId, id);
}

/** Anota la factura de una retención, en la misma transacción en la que se emitió. */
export function registrarFacturaDeRetencionEnTx(
  tx: Pick<TxDeReservas, "retencionesFacturadas">,
  contexto: ContextoOperativo,
  alta: AltaDeFacturaDeRetencion,
): Promise<void> {
  return tx.retencionesFacturadas.insertar(contexto.empresaId, alta);
}

import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { fechaDeNegocio } from "../../../primitivas/tiempo/fecha-de-negocio";
import { datosDeJornada } from "../../empresas/publico";
import type { TxDeReservas } from "./contrato";

/** El día de negocio de un instante en la sucursal: su zona y su hora de corte, la misma regla que usan Caja y el pago al salir. */
export async function jornadaDe(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  sucursalId: string,
  instante: Date,
): Promise<Resultado<FechaCivil, "FECHA_INVALIDA">> {
  const datos = await datosDeJornada(tx, aSucursalId(sucursalId));
  if (!datos.ok) throw new Error("invariante rota: una estadía sin su sucursal");
  const jornada = fechaDeNegocio(instante, datos.valor.zonaHoraria, datos.valor.horaDeCorte);
  return jornada.ok ? ok(jornada.valor) : err("FECHA_INVALIDA");
}

/** El día de negocio de ahora. */
export function jornadaDeHoy(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Resultado<FechaCivil, "FECHA_INVALIDA">> {
  return jornadaDe(tx, contexto, sucursalId, contexto.ahora);
}

/** La hora de corte de la sucursal (`HH:MM`). */
export async function corteDeLaSucursal(tx: TxDeReservas, sucursalId: string): Promise<string> {
  const datos = await datosDeJornada(tx, aSucursalId(sucursalId));
  if (!datos.ok) throw new Error("invariante rota: una sucursal sin sus datos de jornada");
  return datos.valor.horaDeCorte;
}

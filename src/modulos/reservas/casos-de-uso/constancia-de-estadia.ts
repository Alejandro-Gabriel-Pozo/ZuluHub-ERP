import type { ContextoOperativo } from "../../../contexto/contexto";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import { excesoDeLaEstadiaEnTx } from "./capacidad-en-tx";
import type { TxDeReservas } from "./contrato";

/** La constancia de una estadía cargada o corregida: su resumen y, si el grupo no entra en el tipo, el aviso con la capacidad que lo excedió (queda registrado, no bloquea). */
export async function resumenConCapacidad(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  e: Estadia,
) {
  const exceso = await excesoDeLaEstadiaEnTx(tx, contexto.empresaId, e);
  return {
    ...resumenParaLaConstancia(e),
    ...(exceso === null ? {} : { excesoDeCapacidad: exceso }),
  };
}

/** Lo que cambia entre dos estados de la estadía, sin datos de contacto (la constancia guarda identificadores, fechas, estados e importes). */
export function resumenParaLaConstancia(e: Estadia) {
  return {
    sucursalId: e.sucursalId,
    habitacionId: e.habitacionId,
    entrada: e.entrada,
    salida: e.salida,
    estado: e.estado,
    adultos: e.adultos,
    menores: e.menores,
    importePactado: e.importePactado,
    armadoId: e.armadoId,
    camaId: e.camaId,
  };
}

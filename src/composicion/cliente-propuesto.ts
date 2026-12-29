import {
  crearDirectorioDePartes,
  datosDeReceptorSugeridos,
  type ReceptorSugerido,
} from "../modulos/clientes/publico";
import { senasDeLaEstadiaEnTx } from "../modulos/reservas/publico";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import type { Transacciones } from "../puertos/transacciones";
import type { TxDeApp } from "./conexiones";

/**
 * El cliente que la factura propone (dueño, 29/12/2026): el de la venta o el de la estadía. Quien factura lo ve y lo puede cambiar; sacarlo pide confirmación y queda registrado.
 * SUPUESTO (DEC-FIS-115): sin documento que ARCA admita no se propone, porque una factura sin documento sale sin nombre.
 */
export type ClientePropuesto = ReceptorSugerido &
  Readonly<{ documento: NonNullable<ReceptorSugerido["documento"]> }>;

const directorio = crearDirectorioDePartes();

export async function clientePropuestoEnTx(
  tx: TxDeApp,
  empresa: EmpresaId,
  parteId: string | null,
): Promise<ClientePropuesto | null> {
  if (parteId === null) return null;
  const datos = await directorio.datosParaReceptor(tx, empresa, parteId);
  const sugerido = datos === null ? null : datosDeReceptorSugeridos(datos);
  return sugerido === null || sugerido.documento === null
    ? null
    : { ...sugerido, documento: sugerido.documento };
}

/**
 * En una estadía con una seña facturada vigente no se propone cliente (queda consumidor final, como antes): proponer el documento del huésped dejaría sin descontar una seña
 * facturada sin identificar. PROVISORIO hasta que el dueño decida qué pasa cuando los receptores no coinciden. La regla del exento sigue usando al cliente.
 */
export async function propuestoEnLaEstadiaEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadiaId: string,
  cliente: ClientePropuesto | null,
): Promise<ClientePropuesto | null> {
  if (cliente === null) return null;
  const senas = await senasDeLaEstadiaEnTx(tx, contexto, estadiaId);
  return senas.some((s) => s.factura !== null) ? null : cliente;
}

/** El propuesto para una pantalla, en su propia lectura. Quien llama ya autorizó ver la operación. */
export function leerClientePropuesto(
  transacciones: Transacciones<TxDeApp>,
  contexto: ContextoOperativo,
  parteId: string | null,
): Promise<ClientePropuesto | null> {
  return transacciones
    .ejecutar({ contexto, soloLectura: true }, async (tx) =>
      ok(await clientePropuestoEnTx(tx, contexto.empresaId, parteId)),
    )
    .then((r) => (r.ok ? r.valor : null));
}

/** ¿La norma obliga a identificar a ese cliente sin mirar el importe? (en letra B; lo decide fiscal). */
export const esExentoONoAlcanzado = (cliente: ClientePropuesto | null): boolean =>
  cliente?.condicionIva === "EXENTO" || cliente?.condicionIva === "IVA_NO_ALCANZADO";

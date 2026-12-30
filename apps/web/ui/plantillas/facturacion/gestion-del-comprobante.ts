import type { DetalleParaMostrar } from "./modelo-del-detalle";

/**
 * Qué se puede hacer con un comprobante trabado (dueño, 29/12/2026, D1 b y C4): con el punto de venta bloqueado, resincronizar; sin bloqueo, reintentar; y en los dos casos descartar. Es para ofrecer:
 * el servidor vuelve a decidir cada acción (estado, serie, versión, permiso y lo que conteste ARCA).
 */
export function gestionDelComprobante(
  d: Readonly<{ estado: DetalleParaMostrar["estado"]; serieBloqueada: boolean }>,
): Readonly<{ resincronizar: boolean; reintentar: boolean; descartar: boolean }> {
  const trabado = d.estado === "PENDIENTE" || d.estado === "CONFLICTO";
  return {
    resincronizar: trabado && d.serieBloqueada,
    reintentar: trabado && !d.serieBloqueada,
    descartar: trabado,
  };
}

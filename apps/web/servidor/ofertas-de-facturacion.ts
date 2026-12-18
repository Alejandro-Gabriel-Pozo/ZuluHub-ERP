import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): Las ofertas de botones del módulo facturación: notas de crédito y facturas.
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { permisosDeLaPersona } from "./permisos-de-la-persona";

/**
 * ¿La persona puede emitir notas de crédito hoy? Depende SOLO de que `permisosDelActor().acciones` incluya `notas_de_credito.emitir`:
 * esa lista sale del mismo cálculo que el guard, y esa acción es `COMPLETA_CIERRA` (`src/capacidades/modulos/catalogo.ts`), que el
 * guard deja pasar también con el módulo en solo lectura. Por eso el botón y la pantalla de anular SÍ se ofrecen en solo lectura
 * (corrección del dueño, 2026-10-29, cuestionario en la sesión web del carril web). Si `permisosDelActor` falla, no se ofrece
 * (cierra, no abre). Ocultar no es autorizar: la acción vuelve a pasar por el guard, dentro de su transacción.
 */
export async function puedeEmitirNotasDeCredito(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("notas_de_credito.emitir");
}

/**
 * ¿La persona puede emitir una factura hoy? Depende SOLO de que `permisosDelActor().acciones` incluya `comprobantes.emitir_manual`, la
 * acción que el guard de emitir exige (`DECLARACIONES_DE_FACTURACION.emitirComprobanteManual`) y la de las dos lecturas de Emitir.
 * Esa lista sale del mismo cálculo que el guard (`accionesPermitidas`), así que sigue su regla sin repetirla: esa acción es
 * `CREA_AMPLIA` (`catalogo.ts`), que el guard rechaza con el módulo en solo lectura, y entonces el botón NO se ofrece ahí (a
 * diferencia de anular, que sí). Si `permisosDelActor` falla, no se ofrece (cierra, no abre). Ocultar no es autorizar: la acción vuelve a
 * pasar por el guard, dentro de su transacción. Chequeo: `test/web/modulos-de-la-barra.test.ts`.
 */
export async function puedeEmitirFacturas(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("comprobantes.emitir_manual");
}

/**
 * ¿La persona puede mirar comprobantes hoy? Depende SOLO de que `permisosDelActor().acciones` incluya `comprobantes.ver`, la acción que exigen el listado y el listado de un cliente. Es lo que
 * decide si la ficha del cliente ofrece el enlace a sus comprobantes. Si `permisosDelActor` falla, no se ofrece (cierra, no abre). Ocultar no es autorizar: la consulta vuelve a pasar por el guard.
 */
export async function puedeVerComprobantes(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("comprobantes.ver");
}

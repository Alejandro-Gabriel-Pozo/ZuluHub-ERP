import "server-only";
/**
 * Parte dedicada de `modulos.ts` (archivo central, ver su encabezado): Las ofertas de botones del módulo caja: las listas de medios de pago, cuentas de cobro y cajas.
 */
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type {
  AccionesDeLaPantallaDeCaja,
  AccionesDeLista,
} from "../ui/plantillas/caja/lista-de-caja";
import { permisosDeLaPersona } from "./permisos-de-la-persona";

/**
 * Qué botones de una lista de la configuración de caja se ofrecen activos hoy (`medios_de_pago.*`, `cuentas_de_cobro.*` o `cajas.*`, módulo `caja`): los que el SERVIDOR deja
 * hacer según `permisosDelActor` (una lectura por pedido, el mismo cálculo que el guard). Con `caja` en desarrollo o no activo esa lista no trae sus acciones: todo apagado. Sin
 * permisos leídos, todo apagado. Previene: ofrecer un botón que el guard va a rechazar. Es solo una ayuda: cada acción vuelve a pasar por el guard dentro de su transacción.
 */
export async function accionesDeLaListaDeCaja(
  contexto: ContextoOperativo,
  familia: "medios_de_pago" | "cuentas_de_cobro" | "cajas",
): Promise<AccionesDeLista> {
  const permisos = await permisosDeLaPersona(contexto);
  const puede = (accion: ClaveAccion): boolean =>
    permisos !== null && permisos.acciones.includes(accion);
  return {
    agregar: puede(`${familia}.crear`),
    editar: puede(`${familia}.editar`),
    desactivar: puede(`${familia}.desactivar`),
    reactivar: puede(`${familia}.reactivar`),
  };
}

/**
 * Qué acciones de la pantalla «Caja» del mostrador se ofrecen activas hoy: las que el SERVIDOR deja hacer según `permisosDelActor` (una lectura por pedido, el mismo cálculo que el guard).
 * Con `caja` en desarrollo o no activo esa lista no trae sus acciones: todo apagado. Sin permisos leídos, todo apagado. También la consume Cobrar para ofrecer «Abrir caja» a quien puede
 * (DEC-0502). Previene: ofrecer un botón que el guard va a rechazar. Es solo una ayuda: cada acción vuelve a pasar por el guard dentro de su transacción.
 * Chequeo: `test/web/acciones-de-la-pantalla-de-caja.test.ts`.
 */
export async function accionesDeLaPantallaDeCaja(
  contexto: ContextoOperativo,
): Promise<AccionesDeLaPantallaDeCaja> {
  const permisos = await permisosDeLaPersona(contexto);
  const puede = (accion: ClaveAccion): boolean =>
    permisos !== null && permisos.acciones.includes(accion);
  return {
    abrir: puede("sesiones_caja.abrir"),
    iniciarCierre: puede("sesiones_caja.iniciar_cierre"),
    cancelarCierre: puede("sesiones_caja.cancelar_cierre"),
    cerrar: puede("sesiones_caja.cerrar"),
  };
}

/**
 * ¿La persona puede crear cajas? Mismo permiso que el alta (`cajas.crear`, solo el gerente), según `permisosDelActor`. La pantalla «Caja» lo usa para decidir si, cuando la sucursal no tiene caja, ofrece el
 * enlace a «Cajas» o le dice a quién pedírselo. Si no se pudieron leer los permisos, `false` (cierra, no abre). Ocultar el enlace no es autorizar: el alta vuelve a pasar por el guard.
 */
export async function puedeCrearCajas(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("cajas.crear");
}

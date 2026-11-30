import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  guardarElPortal,
  verElPortal,
  type DependenciasDePortalWeb,
  type PortalParaLaPantalla,
} from "../../../src/composicion/portal-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/**
 * El portal de la vidriera: la lectura y la acción de guardar. Finas a propósito (ADR-015, punto 2): resuelven QUIÉN actúa (`conLaEmpresa`: sesión, origen propio y empresa elegida) y llaman a
 * `src/composicion/portal-web.ts`, donde se prueba el resto. El permiso (`vidrieras.administrar_portal`) y la validez de cada dato los decide el servidor, dentro de la transacción: acá no se
 * decide ni se valida nada. La empresa y la persona no viajan: los pone el servidor. Guardar lleva la clave del gesto (`portalId`) y la versión que se vio: repetir no duplica y dos cambios a la
 * vez no se pisan. Chequeo: `test/web/portal-servidor.test.ts`.
 */

const dependencias: DependenciasDePortalWeb = {
  casosDeUso: web.casosDeUsoDePortal,
  consultas: web.consultasDePortal,
  respuesta: dependenciasDeSesion.respuesta,
};

/** El portal de la empresa, con el contexto que ya resolvió la página (o `null` si todavía no lo creó). */
export function cargarElPortal(
  contexto: ContextoOperativo,
): Promise<Respuesta<PortalParaLaPantalla | null>> {
  return verElPortal(dependencias, contexto);
}

/** Guarda el portal con el pedido tal como lo mandó el formulario: la empresa elegida y la persona las fija el servidor. */
export function guardarElPortalDeLaEmpresa(pedido: unknown) {
  return conLaEmpresa((contexto) => guardarElPortal(dependencias, contexto, pedido));
}

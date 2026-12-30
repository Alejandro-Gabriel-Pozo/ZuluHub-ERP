import "server-only";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";

/** Sacar algo de una cuenta ya mostrada sin el permiso se dice con su nombre, para saber a quién pedírselo (DEC-PAN-138, DEC-CAJ-181). `accion` es la propia de la operación. */
export async function conElPermisoDeQuitar<D>(
  contexto: ContextoOperativo,
  accion: ClaveAccion,
  pedido: Promise<Respuesta<D>>,
): Promise<Respuesta<D>> {
  const respuesta = await pedido;
  if (respuesta.ok) return respuesta;
  const error = await errorConElPermisoQueFalta(contexto, respuesta.error, [
    accion,
    "cuentas.anular_mostrada",
  ]);
  return { ok: false, error };
}

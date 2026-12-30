import "server-only";

import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { prefijoDeLosIntentos } from "../../../src/composicion/facturacion-web";
import { comprobanteId } from "../../../src/modulos/fiscal/publico";
import { FORMA_DE_ID } from "../pantallas/comprobante-por-id";
import { intentarYaYEsperar } from "./despacho-inmediato";

/** Ya aceptado por el caso de uso (permiso, estado y serie), intenta el envío de ESE comprobante. Solo alcanza trabajos de la empresa del contexto. */
export async function intentarElEnvio<D>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
  id: unknown,
): Promise<Respuesta<D>> {
  if (respuesta.ok && typeof id === "string" && FORMA_DE_ID.test(id)) {
    await intentarYaYEsperar(contexto.empresaId, prefijoDeLosIntentos(comprobanteId(id)));
  }
  return respuesta;
}

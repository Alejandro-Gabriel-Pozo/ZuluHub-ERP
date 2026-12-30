import "server-only";

import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { errorDelIntento } from "../../../src/composicion/error-del-intento";
import { prefijoDeLosIntentos } from "../../../src/composicion/facturacion-web";
import { comprobanteId } from "../../../src/modulos/fiscal/publico";
import { FORMA_DE_ID } from "../pantallas/comprobante-por-id";
import { intentarYaYEsperar } from "./despacho-inmediato";

/**
 * Ya aceptado por el caso de uso (permiso, estado y serie), intenta el envío de ESE comprobante. Solo alcanza trabajos de la empresa del contexto. Si no salió por una causa con texto, se devuelve ese error; si
 * sigue corriendo, `enProceso` (la pantalla se vuelve a leer una vez más).
 */
export async function intentarElEnvio<D>(
  contexto: ContextoOperativo,
  respuesta: Respuesta<D>,
  id: unknown,
): Promise<Respuesta<D> & Readonly<{ enProceso?: boolean }>> {
  if (!respuesta.ok || typeof id !== "string" || !FORMA_DE_ID.test(id)) return respuesta;
  const intento = await intentarYaYEsperar(
    contexto.empresaId,
    prefijoDeLosIntentos(comprobanteId(id)),
  );
  if (!intento.terminado) return { ...respuesta, enProceso: true };
  const error = errorDelIntento(intento.causa);
  return error === null ? respuesta : { ok: false, error };
}

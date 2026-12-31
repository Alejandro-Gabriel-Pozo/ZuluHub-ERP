import "server-only";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { CoberturaParaLaPantalla } from "../../../src/capacidades/experiencia/vista-de-cobertura";
import { verComoSeCubrio } from "../../../src/composicion/cobertura-de-la-factura-web";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/** Con qué se cubrió una factura a cuenta corriente y cuánto falta. Fina a propósito (ADR-015): quién y en qué empresa; los permisos los decide el servidor. */
export function cargarComoSeCubrio(
  comprobanteId: string,
): Promise<Respuesta<CoberturaParaLaPantalla | null>> {
  return conLaEmpresa((contexto) =>
    verComoSeCubrio(
      {
        comoSeCubrio: () => web.comoSeCubrioLaFactura(),
        respuesta: dependenciasDeSesion.respuesta,
      },
      contexto,
      comprobanteId,
    ),
  );
}

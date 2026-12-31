import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { CoberturaParaLaPantalla } from "../capacidades/experiencia/vista-de-cobertura";
import { importeAJson } from "../primitivas/dinero/importe";
import { aRespuesta, type DependenciasDeRespuesta } from "./a-respuesta";
import type {
  CoberturaDeUnaFactura,
  crearVerComoSeCubrioLaFactura,
} from "./cobertura-de-la-factura";
import type { ContextoOperativo } from "../contexto/contexto";

const presentar = (c: CoberturaDeUnaFactura | null): CoberturaParaLaPantalla | null =>
  c === null
    ? null
    : {
        falta: importeAJson(c.falta),
        detalle:
          c.detalle === null
            ? null
            : {
                clienteId: c.detalle.clienteId,
                cargado: importeAJson(c.detalle.cargado),
                movimientos: c.detalle.movimientos.map((m) => ({
                  ...m,
                  importe: importeAJson(m.importe),
                })),
              },
      };

export async function verComoSeCubrio(
  d: Readonly<{
    comoSeCubrio: () => ReturnType<typeof crearVerComoSeCubrioLaFactura>;
    respuesta: DependenciasDeRespuesta;
  }>,
  contexto: ContextoOperativo,
  comprobanteId: string,
): Promise<Respuesta<CoberturaParaLaPantalla | null>> {
  return aRespuesta(await d.comoSeCubrio()(contexto, { comprobanteId }), d.respuesta, presentar);
}

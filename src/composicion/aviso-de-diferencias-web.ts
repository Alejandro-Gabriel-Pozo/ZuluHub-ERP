import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";
import { ok } from "../primitivas/resultado/resultado";

/**
 * El aviso de «la factura tiene diferencias sin resolver» al pagar (DEC-COM-227). Es un aviso, no un freno: si la lectura falla (el error queda registrado por `accionDeCompras`), devuelve vacío y se puede pagar igual.
 * Chequeo: `test/integracion/compras-aviso-de-diferencias.test.ts`.
 */
export type DependenciasDeAvisoDeDiferencias = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "comprobantesConDiferenciasSinResolver"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export async function comprobantesConAviso(
  d: DependenciasDeAvisoDeDiferencias,
  contexto: ContextoOperativo,
  comprobanteIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const respuesta = await accionDeCompras(
    d.respuesta,
    {},
    () => ok({ comprobanteIds }),
    (entrada) => d.consultas().comprobantesConDiferenciasSinResolver(contexto, entrada),
    (ids) => ids,
  );
  return new Set(respuesta.ok ? respuesta.dato : []);
}

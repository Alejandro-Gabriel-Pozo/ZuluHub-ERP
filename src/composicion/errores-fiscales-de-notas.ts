import type { CodigoFiscal } from "../capacidades/experiencia/respuesta-fiscal";

/**
 * El rechazo del tope de las notas de crédito (dueño, 29/12/2026): con algo en trámite en ARCA se dice cuánto; sin nada en trámite, cuánto falta
 * acreditar. Vive aparte para que `errores-fiscales.ts` no pase el tope de líneas.
 */
export function errorDeNotaQueSupera(
  error: Readonly<Record<string, unknown>>,
): Readonly<{ codigo: CodigoFiscal; parametros: Readonly<{ importe: unknown }> }> | null {
  if (error["codigo"] !== "NOTA_SUPERA_LO_FACTURADO") return null;
  const enTramite = error["enTramite"];
  return typeof enTramite === "string"
    ? { codigo: "FISCAL_NOTA_EN_TRAMITE", parametros: { importe: enTramite } }
    : { codigo: "FISCAL_NOTA_SUPERA_LO_FACTURADO", parametros: { importe: error["falta"] } };
}

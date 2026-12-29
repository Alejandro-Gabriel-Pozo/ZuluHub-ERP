import type { CodigoFiscal } from "../capacidades/experiencia/respuesta-fiscal";

/**
 * El rechazo del tope de las notas de crédito (dueño, 29/12/2026). Con algo en trámite en ARCA se dice cuánto; sin nada en trámite no hay texto
 * propio aprobado y sale el genérico (interfaz sobria). Vive aparte para que `errores-fiscales.ts` no pase el tope de líneas.
 */
export function errorDeNotaQueSupera(
  error: Readonly<Record<string, unknown>>,
): Readonly<{ codigo: CodigoFiscal; parametros?: Readonly<{ importe: string }> }> | null {
  if (error["codigo"] !== "NOTA_SUPERA_LO_FACTURADO") return null;
  const importe = error["enTramite"];
  return typeof importe === "string"
    ? { codigo: "FISCAL_NOTA_EN_TRAMITE", parametros: { importe } }
    : { codigo: "FISCAL_NOTA_SUPERA_LO_FACTURADO" };
}

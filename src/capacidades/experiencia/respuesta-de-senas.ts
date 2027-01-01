import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * Los códigos públicos de «Deshacer una seña aplicada»: cada rechazo que la persona puede entender o corregir tiene su texto (DEC-PAN-138); lo demás sale con los genéricos de siempre. Cómo se llega
 * desde el error del caso de uso lo decide `src/composicion/saldo-a-favor-web.ts`.
 */
export const CLAVES_DE_ERRORES_DE_SENAS = {
  CUENTA_SENA_YA_CAMBIO: "cuenta_corriente.sena_aplicada.ya_cambio",
  CUENTA_SENA_CON_NOTA: "cuenta_corriente.sena_aplicada.con_nota",
  CUENTA_SENA_MOTIVO: "cuenta_corriente.sena_aplicada.motivo_invalido",
} as const satisfies Record<string, ClaveDeTexto>;

export type CodigoDeSenas = keyof typeof CLAVES_DE_ERRORES_DE_SENAS;

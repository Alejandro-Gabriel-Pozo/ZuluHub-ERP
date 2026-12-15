/**
 * La tolerancia de cierre de lo IMPORTADO desde ARCA (CVC-7a; DEC-CVC-024, SUPUESTO de Padre, reversible; criterio P2 del 09/12/2026): 0,10 ARS por comprobante, en centavos enteros. UN solo lugar: ni los
 * lectores, ni las pantallas, ni la base la repiten (la base NO tiene un CHECK con este número). Hasta la tolerancia (inclusive) la fila entra sin marca; por encima, lleva la alarma «Diferencia con ARCA», que
 * informa y no bloquea. NO es la regla de la carga manual (cierre exacto, `desglose.ts`): son dos reglas con su nombre. Más adelante se parametriza: por eso es lo único que habrá que mover.
 * Previene: dos números de tolerancia distintos en el Excel, el CSV y la pantalla. Chequeo: `fila-importada.test.ts` (0,00 / 0,05 / 0,10 sin marca y 0,11 con marca) y `tolerancia.test.ts` (el número vive acá).
 */
export const TOLERANCIA_DE_CIERRE_DE_IMPORTACION = 10n;

/** ¿La diferencia (en centavos, con signo) pasa la tolerancia? */
export function superaLaTolerancia(diferenciaEnCentavos: bigint): boolean {
  const absoluta = diferenciaEnCentavos < 0n ? -diferenciaEnCentavos : diferenciaEnCentavos;
  return absoluta > TOLERANCIA_DE_CIERRE_DE_IMPORTACION;
}

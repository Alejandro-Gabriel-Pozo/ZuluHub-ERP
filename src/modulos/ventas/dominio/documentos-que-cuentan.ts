/**
 * Qué documentos de un ticket cuentan para la plata (el tope de devolución en caja y lo que una nota de crédito puede asignar a la cuenta): con una factura vigente, SOLO ella; sin ninguna, todos.
 * Previene que la nota de una factura ya reemplazada respalde una devolución contra la factura nueva. Chequeo: `documentos-que-cuentan.test.ts`.
 */
export function documentosQueCuentan<D extends Readonly<{ vigente: boolean }>>(
  documentos: readonly D[],
): readonly D[] {
  const vigentes = documentos.filter((d) => d.vigente);
  return vigentes.length > 0 ? vigentes : documentos;
}

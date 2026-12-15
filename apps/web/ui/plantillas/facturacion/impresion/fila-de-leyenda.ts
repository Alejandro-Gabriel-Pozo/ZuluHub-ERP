/**
 * La leyenda del receptor que la hoja dibuja en una fila propia, sin rótulo, y la fila. La de la condición frente al IVA (versión 3 en
 * adelante); en la versión 2, que no la trae, la del consumidor final sin nombre (`receptor.leyenda`). DECISIÓN del dueño, 15/12/2026
 * (DEC-FIS-048): el consumidor final sin nombre se imprime «Consumidor Final» en el cliente y la leyenda legal «A CONSUMIDOR FINAL» va
 * SIEMPRE en su propia fila, nunca como nombre. Chequeo: `test/web/impresion-mapeo.test.ts`. Aparte de `modelo-de-la-hoja.ts`, que está
 * en el tope de 400 líneas (por eso el tipo es estructural: importarlo haría un ciclo).
 */
export const leyendaAparte = (receptor: {
  nombre: string | null;
  leyenda?: string;
  leyendaDeCondicion?: string;
}): string | undefined =>
  receptor.leyendaDeCondicion ?? (receptor.nombre === null ? receptor.leyenda : undefined);

export const filaDeLeyenda = (
  valor: string | undefined,
): readonly { rotulo: null; valor: string }[] =>
  valor === undefined ? [] : [{ rotulo: null, valor }];

/** Con `leyenda` (versión 2 en adelante) el receptor es consumidor final: sin nombre es «Consumidor Final»; en la versión 1, el texto de siempre. */
export const claveDelClienteSinNombre = (receptor: { leyenda?: string }) =>
  receptor.leyenda === undefined
    ? ("fiscal.pantalla.consumidor_final" as const)
    : ("fiscal.pantalla.imprimir_cliente_consumidor_final" as const);

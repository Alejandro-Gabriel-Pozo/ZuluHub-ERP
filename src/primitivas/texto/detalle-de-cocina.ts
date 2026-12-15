/**
 * El detalle de cocina de un renglón de comanda (0038, `detalle_de_cocina_valido`): una lista de textos del catálogo, de 1 a `LARGO_MAXIMO_DE_UN_DETALLE_DE_COCINA`
 * caracteres cada uno, y como mucho `MAXIMO_DE_DETALLES_DE_COCINA` textos por renglón. La base los copia y una prueba de integración compara los números
 * (`combos-salon.test.ts`). Previene: armar un papel de cocina que la base rechaza al enviar.
 */
export const LARGO_MAXIMO_DE_UN_DETALLE_DE_COCINA = 200;
export const MAXIMO_DE_DETALLES_DE_COCINA = 50;

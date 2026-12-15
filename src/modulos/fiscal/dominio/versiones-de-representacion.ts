/**
 * Las versiones de representación del modelo de impresión y desde cuál lleva cada bloque (aparte de `modelo-de-impresion.ts`, que
 * está en el tope de 400 líneas). Una regla, un lugar: quien arma el modelo pregunta acá.
 */

/**
 * Las versiones que este código sabe dibujar; cualquier otra se rechaza (`VERSION_DE_REPRESENTACION_DESCONOCIDA`):
 * lista cerrada, no «todo lo menor o igual a la actual», para que subir la versión sea una decisión explícita.
 * - 1: el formato anterior a los textos legales de la RG 5614/2024. Se conserva SIN CAMBIOS: lo sellado con 1
 *   reimprime idéntico (golden `modelo-factura-b-marca-*` y `modelo-nota-de-credito-a-produccion`). No incluía la
 *   leyenda «A CONSUMIDOR FINAL» aunque la norma la pedía antes; no se corrige por diseño.
 * - 2: suma la leyenda del receptor consumidor final, la de crédito fiscal de la A a monotributista, el bloque de transparencia fiscal de la B, el contacto congelado
 *   de la sucursal (D-98) y el modo de precio.
 * - 3: suma la leyenda de la condición del receptor frente al IVA (RG 1415 Anexo II A.II a.4, e.4, f.4). La 2 no la lleva y
 *   reimprime idéntica.
 * - 4: suma la unidad del renglón («1,250 kg»): el símbolo congelado al emitir (`comprobante_linea.unidad`) se imprime junto a la cantidad
 *   cuando hay (ventas pasa `null` para la unidad base, que no se imprime). Las versiones 1 a 3 no la llevan y reimprimen idéntico.
 * - 5: suma el bloque de servicio (período facturado desde/hasta y fecha de vencimiento del pago) a la factura, la nota de crédito y la
 *   de débito que lo tienen (DEC-FIS-018 a 020). Sin período, la 5 imprime igual que la 4; las versiones 1 a 4 no lo llevan y reimprimen idéntico.
 * - 6: la Factura A cuyo precio se cargó con IVA incluido imprime el precio unitario SIN IVA (4 decimales); el importe de la línea sigue con IVA
 *   (DEC-FIS-041 a 043). La B, la C y la A cargada sin IVA no cambian; las versiones 1 a 5 reimprimen idéntico.
 * - 7: suma la condición de venta que eligió quien emite (RG 1415 Anexo II B.e; DEC-FIS-045), en el bloque del receptor. La base la exige desde
 *   la 7 (0188); lo sellado con 1 a 6 no la tiene y reimprime idéntico. Los datos de la estadía que DEC-FIS-043 anotaba para la 7 pasan a la 8.
 * Previene que reimprimir un AUTORIZADO muestre textos que su original no tenía. Sin migración: la columna es
 * `smallint` con `CHECK (>= 1)` (0009) y `emitir-comprobante` sella `VERSION_DE_REPRESENTACION_ACTUAL`. Chequeo:
 * los golden de la 1 a la 7 y la prueba de versiones desconocidas de `modelo-de-impresion.test.ts`.
 */
export const VERSIONES_SOPORTADAS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** La que sellan los comprobantes nuevos. */
export const VERSION_DE_REPRESENTACION_ACTUAL = 7;

/** Primera versión que lleva los textos legales de la norma; las anteriores no los llevan. */
export const PRIMERA_VERSION_CON_TEXTOS_LEGALES = 2;

/**
 * Primera versión que lleva el contacto de la sucursal (D-98). Aparte de los textos legales: el contacto no es un texto de la
 * norma y una versión futura puede cambiar uno sin tocar el otro. La 1 no lo lleva y reimprime idéntica.
 */
export const PRIMERA_VERSION_CON_CONTACTO = 2;

/** Primera versión que lleva el nombre de la sucursal (D-114). Constante propia, por la misma razón que el contacto. La 1 no lo lleva. */
export const PRIMERA_VERSION_CON_SUCURSAL = 2;

/**
 * Primera versión que expone el modo de precio, para que la vista elija el encabezado de la columna de precio. Aparte de las
 * otras dos por la misma razón que el contacto: una versión futura puede cambiar una sin tocar las demás. La 1 no lo lleva.
 */
export const PRIMERA_VERSION_CON_MODO_DE_PRECIO = 2;

/**
 * Primera versión que lleva la leyenda de la condición del receptor (RG 1415 Anexo II A.II). Constante propia por la misma razón que el
 * contacto. Qué versión se usa al emitir: siempre `VERSION_DE_REPRESENTACION_ACTUAL`, que es la mayor de `VERSIONES_SOPORTADAS`
 * (`versiones-de-representacion.test.ts` lo exige); un comprobante emitido conserva la que selló.
 */
export const PRIMERA_VERSION_CON_LEYENDA_DE_CONDICION = 3;

/**
 * Primera versión que lleva la unidad del renglón («kg» junto a la cantidad). Constante propia por la misma razón que el contacto: una versión
 * futura puede cambiar una sin tocar las demás. Las versiones 1 a 3 reimprimen idéntico, aunque el renglón guardado tenga unidad.
 */
export const PRIMERA_VERSION_CON_UNIDAD = 4;

/**
 * Primera versión que lleva el bloque de servicio (el período y el vencimiento de pago que el comprobante ya guarda). Constante propia por la
 * misma razón que el contacto. Las versiones 1 a 4 reimprimen idéntico aunque el comprobante guardado tenga período.
 */
export const PRIMERA_VERSION_CON_SERVICIO = 5;

/**
 * Primera versión que imprime el precio unitario sin IVA en la Factura A cargada con IVA incluido. Constante propia por la misma razón que
 * el contacto. Las versiones 1 a 5 reimprimen idéntico aunque el comprobante sea una A.
 */
export const PRIMERA_VERSION_CON_NETO_EN_LA_A = 6;

/**
 * Primera versión que imprime la condición de venta (DEC-FIS-045). Constante propia por la misma razón que el contacto. Es también desde la
 * que la base la exige (`comprobante_condicion_de_venta_obligatoria_ck`, 0188, escribe el número a mano): una prueba de integración compara.
 */
export const PRIMERA_VERSION_CON_CONDICION_DE_VENTA = 7;

/** La unidad que se imprime en un renglón de un comprobante de esa versión: nada si la versión no la lleva o el renglón no tiene. */
export const unidadSegunLaVersion = (
  version: number,
  unidad: string | null,
): Readonly<{ unidad?: string }> =>
  version >= PRIMERA_VERSION_CON_UNIDAD && unidad !== null ? { unidad } : {};

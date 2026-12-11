/**
 * El aviso «Guardado» que sigue a guardar la ficha de un producto o su precio (hallazgo H17 del informe de Usuario 0: la pantalla se recargaba sin decir que se guardó). La acción de servidor redirige a la
 * misma pantalla con `?guardado=1`; la pantalla lo lee con `seGuardo`, que solo acepta ese valor exacto: cualquier otro (vacío, repetido, otro texto) se ignora y no muestra nada (lista cerrada, ante la duda no
 * avisa). Una regla, un lugar: el nombre y el valor del parámetro viven acá y los usan las acciones, las páginas y el componente que lo limpia de la dirección.
 */
export const PARAMETRO_DE_GUARDADO = "guardado";
const VALOR_DE_GUARDADO = "1";

/** La misma ruta, marcada para mostrar «Guardado» una vez. */
export const conAvisoDeGuardado = (ruta: string): string =>
  `${ruta}?${PARAMETRO_DE_GUARDADO}=${VALOR_DE_GUARDADO}`;

/** Si la dirección trae la marca de «se guardó»: solo el valor exacto `1`. Sin parámetros (una página llamada sin ellos) no hay aviso: cierra. */
export const seGuardo = (
  parametros: Readonly<Record<string, string | readonly string[] | undefined>> | undefined,
): boolean => parametros?.[PARAMETRO_DE_GUARDADO] === VALOR_DE_GUARDADO;

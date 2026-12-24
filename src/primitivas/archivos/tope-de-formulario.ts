/**
 * El archivo más grande que viaja dentro del envío de un formulario: la app limita el envío a 4 MB (`apps/web/next.config`) y esto deja margen para lo demás. Lo usan la pantalla (para no
 * enviar de más) y el servidor (que lo vuelve a controlar).
 */
export const TOPE_DE_BYTES_DE_ARCHIVO_DE_FORMULARIO = 3_670_016;

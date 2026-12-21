/**
 * El largo máximo del token opaco de una invitación (el que viaja en el enlace y en la cookie): 512 caracteres. Una sola definición: la pantalla de la invitación,
 * el pedido de ingreso y la aceptación en el servidor la importan. Lo que pasa de ese largo no es un token nuestro y se rechaza antes de buscarlo.
 */
export const LARGO_MAXIMO_DEL_TOKEN = 512;

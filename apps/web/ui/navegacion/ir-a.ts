/**
 * Navega a una dirección con una carga completa de la página (`window.location.assign`), a donde manda la pantalla cuando una acción de servidor terminó (las acciones no redirigen: un `redirect` dentro de
 * una acción pierde el host). Vive aparte para que las pruebas de componentes lo reemplacen (en el navegador `location.assign` no se puede espiar). Quien lo llama pasa una dirección propia, ya validada.
 */
export function irA(direccion: string): void {
  window.location.assign(direccion);
}

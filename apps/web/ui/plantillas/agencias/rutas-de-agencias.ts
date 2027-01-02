export const RUTA_DE_AGENCIAS = "/agencias";
export const RUTA_DE_LIQUIDACIONES_DE_AGENCIAS = "/agencias/liquidaciones";
/** El alta de un cliente que vuelve a «Agencias» al guardar. */
export const RUTA_DE_NUEVO_CLIENTE_PARA_AGENCIA = `/clientes/nuevo?volver=${encodeURIComponent(RUTA_DE_AGENCIAS)}`;

/**
 * El desglose de un comprobante cargado (CVC-2c) vive en `src/primitivas/comprobante-fiscal/desglose.ts` desde CVC-3c-2: lo calculan el servidor y la pantalla de carga con la MISMA función (una regla, un lugar),
 * y la pantalla no puede importar los módulos. Este archivo solo lo reexporta para el módulo.
 */
export * from "../../../primitivas/comprobante-fiscal/desglose";

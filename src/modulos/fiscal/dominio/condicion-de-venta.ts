/**
 * La condición de venta del comprobante (DEC-FIS-045). La lista, su orden y su validación viven en `primitivas/comprobante-fiscal/condicion-de-venta`
 * (las usan también las pantallas, que no pueden importar fiscal); acá se reexportan con los nombres de fiscal, como `condicion-iva-receptor.ts`.
 */
export {
  CONDICIONES_DE_VENTA,
  condicionesDeVentaValidas,
  esCondicionDeVenta,
  type CondicionDeVenta,
  type CondicionesDeVenta,
} from "../../../primitivas/comprobante-fiscal/condicion-de-venta";

/** La caja fuerte (E1a) que sale por `publico.ts`: los tipos de sus casos de uso y de su consulta. En su archivo para que ninguno pase de 400 líneas. */
export type {
  EntradaDeCrearCajaFuerte,
  ErrorAlCrearCajaFuerte,
  SalidaDeCrearCajaFuerte,
} from "../casos-de-uso/crear-caja-fuerte";
export type {
  EntradaDeArrancarCajaFuerte,
  EntradaDeContarCajaFuerte,
  ErrorAlArrancarCajaFuerte,
  ErrorAlContarCajaFuerte,
  SalidaDeArrancarCajaFuerte,
  SalidaDeContarCajaFuerte,
} from "../casos-de-uso/contar-caja-fuerte";
export type {
  EntradaDeAnularTraspasoDeCajaFuerte,
  EntradaDeTraspasarCajaFuerte,
  ErrorAlAnularTraspasoDeCajaFuerte,
  ErrorAlTraspasarCajaFuerte,
  SalidaDeAnularTraspasoDeCajaFuerte,
  SalidaDeTraspasarCajaFuerte,
} from "../casos-de-uso/traspasar-caja-fuerte";
export type {
  CajaFuerteDeLista,
  CajasFuertesDeLaSucursal,
  EntradaDeListarCajasFuertes,
  ErrorAlListarCajasFuertes,
} from "../consultas/listar-cajas-fuertes";
export type {
  EntradaDeHistorialDeCajaFuerte,
  ErrorAlVerElHistorialDeCajaFuerte,
  FilaDeHistorialDeCajaFuerte,
  HistorialDeCajaFuerte,
} from "../consultas/historial-de-caja-fuerte";

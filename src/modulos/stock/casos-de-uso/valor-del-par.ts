import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { ARS } from "../../../primitivas/dinero/moneda";
import { multiplicarPrecioPorCantidad } from "../../../primitivas/dinero/monto-exacto";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE, redondear } from "../../../primitivas/dinero/redondeo";

/**
 * El valor de las unidades con costo de un par (depósito, artículo): costo unitario × cantidad valorizada, redondeado una sola vez (`MITAD_SUBE_SIMETRICA`).
 * Una regla, un lugar: la pantalla «Valorizado» y su Excel tienen que dar el mismo importe.
 */
export const valorDelPar = (costoUnitario: string, cantidadValorizada: string) =>
  redondear(
    multiplicarPrecioPorCantidad(
      ARS,
      precioUnitarioDesdeTexto(costoUnitario),
      cantidadDesdeTexto(cantidadValorizada),
    ),
    POLITICA_VIGENTE,
  );

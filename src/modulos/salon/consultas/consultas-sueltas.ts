import { crearConsultaDeCapacidad } from "./capacidad";
import type { DependenciasDeConsultasDeSalon } from "./contrato";
import { crearConsultaDeParteDeMesaDividida } from "./parte-de-mesa-dividida";
import { crearConsultaDeCerradasSinConsumo } from "./sin-consumo";

/** Las consultas del salón que viven cada una en su archivo, juntas: `consultas.ts` las suma de una vez. */
export function crearConsultasSueltas(dependencias: DependenciasDeConsultasDeSalon) {
  return {
    ...crearConsultaDeCapacidad(dependencias),
    ...crearConsultaDeCerradasSinConsumo(dependencias),
    ...crearConsultaDeParteDeMesaDividida(dependencias),
  };
}

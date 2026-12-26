import type { DependenciasDeSalon } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarCambioDeMesa } from "./cambio-de-mesa";
import { armarCerrarMesaACuenta, armarCerrarMesaALaHabitacion } from "./cerrar-mesa-a-cuenta";
import { armarCobro } from "./cobro";
import { armarDivision } from "./dividir";
import { armarEnvios } from "./envios";
import { armarFiguras } from "./figuras";
import { armarMesas } from "./mesas";
import { armarOcupacion } from "./ocupacion";
import { armarPedido } from "./pedido";
import { armarPrecuenta } from "./precuenta";
import { armarSinConsumo } from "./sin-consumo";
import { armarUnion } from "./unir";

/**
 * Los casos de uso del salón, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara `DECLARACIONES`: uno
 * nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeSalon(dependencias: DependenciasDeSalon) {
  return {
    ...armarMesas(dependencias),
    ...armarFiguras(dependencias),
    ...armarPedido(dependencias),
    ...armarOcupacion(dependencias),
    ...armarCambioDeMesa(dependencias),
    ...armarCobro(dependencias),
    ...armarCerrarMesaACuenta(dependencias),
    ...armarCerrarMesaALaHabitacion(dependencias),
    ...armarEnvios(dependencias),
    ...armarUnion(dependencias),
    ...armarDivision(dependencias),
    ...armarSinConsumo(dependencias),
    ...armarPrecuenta(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeSalon = ReturnType<typeof crearCasosDeUsoDeSalon>;

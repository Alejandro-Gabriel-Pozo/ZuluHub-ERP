import { armarAgregarConcepto, armarQuitarConcepto } from "./conceptos";
import type { DependenciasDeTarifas } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import { armarCargarFeriado, armarDarDeBajaFeriado } from "./feriados";
import { armarAgregarPeriodo, armarDarDeBajaPeriodo } from "./periodos";
import { armarCargarRegla } from "./reglas";
import {
  armarCrearTarifa,
  armarEditarTarifa,
  armarPausarTarifa,
  armarReactivarTarifa,
} from "./tarifas";
import { armarCargarValores } from "./valores";
import { armarDesvincularTarifa, armarVincularTarifa } from "./vinculos";

/**
 * Los casos de uso de las tarifas, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara `DECLARACIONES` (qué acción exige cada uno y
 * cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeTarifas(dependencias: DependenciasDeTarifas) {
  return {
    crearTarifa: armarCrearTarifa(dependencias),
    editarTarifa: armarEditarTarifa(dependencias),
    pausarTarifa: armarPausarTarifa(dependencias),
    reactivarTarifa: armarReactivarTarifa(dependencias),
    agregarConcepto: armarAgregarConcepto(dependencias),
    quitarConcepto: armarQuitarConcepto(dependencias),
    agregarPeriodo: armarAgregarPeriodo(dependencias),
    darDeBajaPeriodo: armarDarDeBajaPeriodo(dependencias),
    cargarValores: armarCargarValores(dependencias),
    cargarRegla: armarCargarRegla(dependencias),
    cargarFeriado: armarCargarFeriado(dependencias),
    darDeBajaFeriado: armarDarDeBajaFeriado(dependencias),
    vincularTarifa: armarVincularTarifa(dependencias),
    desvincularTarifa: armarDesvincularTarifa(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeTarifas = ReturnType<typeof crearCasosDeUsoDeTarifas>;

import type { DependenciasDeCatalogo } from "../../catalogo/publico";
import type { DECLARACIONES } from "./declaraciones";
import { armarEditarFotoDeProducto } from "./foto-de-producto";
import { armarGuardarCartaPublica } from "./guardar-carta-publica";
import { armarOcultarProducto } from "./ocultar-producto";
import { armarDestacarRenglon, armarOrdenarRenglonesDeSeccion } from "./orden-de-carta";
import { armarReordenarSeccionesDeCarta } from "./reordenar-secciones";
import { armarEditarSeccionDeCartaDeProducto } from "./seccion-de-carta-de-producto";
import {
  armarCrearSeccionDeCarta,
  armarDesactivarSeccionDeCarta,
  armarEditarSeccionDeCarta,
  armarReactivarSeccionDeCarta,
} from "./secciones";

/**
 * Los casos de uso de la carta (cómo se presenta el catálogo al público: la carta pública, sus secciones y el botón «Ocultar»), listos para que la composición
 * los ofrezca. Operan sobre la MISMA transacción del catálogo (`DependenciasDeCatalogo`, por `catalogo/publico.ts`: esta separación es de código, no de esquema,
 * así que no hace falta una transacción propia). El `satisfies` exige que sean EXACTAMENTE los que declara `DECLARACIONES`: uno nuevo sin declarar, o una
 * declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeCarta(dependencias: DependenciasDeCatalogo) {
  return {
    ocultarProducto: armarOcultarProducto(dependencias),
    guardarCartaPublica: armarGuardarCartaPublica(dependencias),
    crearSeccionDeCarta: armarCrearSeccionDeCarta(dependencias),
    editarSeccionDeCarta: armarEditarSeccionDeCarta(dependencias),
    desactivarSeccionDeCarta: armarDesactivarSeccionDeCarta(dependencias),
    reactivarSeccionDeCarta: armarReactivarSeccionDeCarta(dependencias),
    reordenarSeccionesDeCarta: armarReordenarSeccionesDeCarta(dependencias),
    ordenarRenglonesDeSeccion: armarOrdenarRenglonesDeSeccion(dependencias),
    destacarRenglon: armarDestacarRenglon(dependencias),
    editarSeccionDeCartaDeProducto: armarEditarSeccionDeCartaDeProducto(dependencias),
    editarFotoDeProducto: armarEditarFotoDeProducto(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeCarta = ReturnType<typeof crearCasosDeUsoDeCarta>;

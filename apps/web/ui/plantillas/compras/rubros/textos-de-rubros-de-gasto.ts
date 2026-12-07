import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import type { TextosDeRubrosDeGasto } from "./modelo-de-rubros-de-gasto";

/**
 * Los textos de «Rubros de gasto» ya resueltos (Compras GS-1). Acá no se arma ningún texto nuevo: «Rubros de gasto», «Nuevo rubro» y «Desactivar» son los aceptados en DEC-COM-026; «Guardar» y
 * «Desactivado» son los que ya existen en el catálogo; el error de un nombre repetido es `compras.rubro.ya_existe` y el de todo lo demás, el genérico de compras.
 */
export function textosDeRubrosDeGasto(): TextosDeRubrosDeGasto {
  return {
    titulo: texto({}, "compras.rubro.titulo"),
    nuevo: texto({}, "compras.rubro.nuevo"),
    guardar: texto({}, "caja.accion.guardar"),
    desactivar: texto({}, "compras.rubro.desactivar"),
    desactivado: texto({}, "caja.estado.desactivado"),
  };
}

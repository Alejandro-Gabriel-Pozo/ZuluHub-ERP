import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { UNIDADES } from "../../../../../src/primitivas/unidades/unidades";
import { textoDeLaUnidad } from "../produccion/modelo-de-ordenes";

/**
 * Lo que ofrece el alta rápida de un producto de la cocina (DEC-PRO-011 y DEC-PRO-013): «¿Qué es?» (Materia prima, Elaborado, Reventa), «Unidad» y los valores de partida. Lo comparten «Nuevo producto»
 * dentro de la hoja de ingredientes y las filas de la carga rápida: una regla, un lugar. Puro: sin React ni servidor. Los textos salen del catálogo (los de las clases y de las unidades ya aprobados);
 * el orden de las clases es el de la hoja de ingredientes. Qué clase o unidad es válida lo decide el servidor: esto solo ofrece.
 */

/** Las clases que la cocina da de alta, en el orden en que se muestran, y el texto de cada una. La primera es la de partida: lo que la cocina llama «insumo» se da de alta como materia prima. */
export const CLASES_DE_LA_COCINA = [
  { clase: "MATERIA_PRIMA", texto: "catalogo.clase.materia_prima" },
  { clase: "ELABORADO", texto: "catalogo.clase.elaborado" },
  { clase: "REVENTA", texto: "catalogo.clase.reventa" },
] as const satisfies readonly Readonly<{ clase: string; texto: ClaveDeTexto }>[];

/** La unidad con la que abre el alta rápida: la misma con la que abre el alta de un producto. */
const UNIDAD_INICIAL = "UNIDAD";

type Opcion = Readonly<{ valor: string; etiqueta: string }>;

export type OpcionesDeAltaRapida = Readonly<{
  clases: readonly Opcion[];
  unidades: readonly Opcion[];
  claseInicial: string;
  unidadInicial: string;
}>;

const TEXTO_DE_LA_CLASE: Readonly<Record<string, ClaveDeTexto>> = {
  MATERIA_PRIMA: "catalogo.clase.materia_prima",
  INSUMO: "catalogo.clase.insumo",
  ELABORADO: "catalogo.clase.elaborado",
  REVENTA: "catalogo.clase.reventa",
};

/** Las opciones con las clases que se pidan (las que dice el servidor, p. ej. las que se compran); sin pedirlas, las de la cocina. Una clase sin texto no se ofrece. */
export function armarLasOpcionesDeAltaRapida(
  d: DiccionarioResuelto = {},
  clases: readonly string[] = CLASES_DE_LA_COCINA.map((c) => c.clase),
): OpcionesDeAltaRapida {
  const ofrecidas = clases.flatMap((clase) => {
    const clave = TEXTO_DE_LA_CLASE[clase];
    return clave === undefined ? [] : [{ valor: clase, etiqueta: texto(d, clave) }];
  });
  return {
    clases: ofrecidas,
    unidades: Object.keys(UNIDADES).map((id) => ({ valor: id, etiqueta: textoDeLaUnidad(id, d) })),
    claseInicial: ofrecidas[0]?.valor ?? "",
    unidadInicial: UNIDAD_INICIAL,
  };
}

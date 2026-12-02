import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION } from "../../../../../src/primitivas/texto/descripcion-de-opcion";

/**
 * Lo que las pantallas de opciones muestran de la FICHA de cada opción (DEC-CAT-021, DEC-CAT-022 y DEC-CAT-024; maqueta «Opciones del administrador» versión 3, aprobada por el dueño el
 * 02/12/2026): la descripción breve (una por empresa, grupo y nombre; la leen todos los platos que la usan), si la ficha está activa y en cuántas opciones se usa, y el rótulo de solo lectura «Lleva
 * receta» / «Sin receta» (derivado del consumo cargado: nunca se escribe). Puro: sin React ni servidor; los textos salen del catálogo y no se arma ningún texto nuevo, solo se eligen los aprobados.
 * El largo de la descripción NO se escribe acá: viene de la primitiva (una regla, un lugar).
 */

/** La ficha de una opción como la entrega la composición: `null` si la opción no tiene (o aún no se le cargó una). */
export type FichaDeLaPantalla = Readonly<{
  descripcion: string;
  /** Una ficha desactivada deja de verse en la carta pero no se pierde ni se desvincula. */
  activa: boolean;
  /** Cuántas opciones de la empresa la usan (incluida esta). */
  usos: number;
  /** La versión que se vio de la ficha compartida: al guardar viaja de vuelta, y si otra persona la cambió en otro plato el servidor rechaza («Otra persona cambió las opciones»). */
  version: number;
}>;

/** Lo que la fila de una opción lleva de su ficha, ya en texto. */
export type FichaDeLaFilaArmada = Readonly<{
  /** «Se usa en 4 platos» / «Se usa en 1 plato». */
  usaEn: string;
  /** Si está activa: los botones «Desactivar» / «Activar» y el rótulo «Desactivado» dependen de esto. */
  activa: boolean;
  /** La versión de la ficha que se vio (`FichaDeLaPantalla.version`): viaja al guardar en `opcion_<fila>_fichaVersion`. */
  version: number;
}>;

/** Los textos de la ficha que comparten todas las filas de un grupo. */
export type TextosDeLaFicha = Readonly<{
  descripcionDelCampo: string;
  largoMaximoDeLaDescripcion: number;
  desactivar: string;
  activar: string;
  desactivado: string;
}>;

export function armarLosTextosDeLaFicha(d: DiccionarioResuelto): TextosDeLaFicha {
  return {
    descripcionDelCampo: texto(d, "catalogo.opciones.descripcion"),
    largoMaximoDeLaDescripcion: LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_OPCION,
    desactivar: texto(d, "catalogo.accion.desactivar"),
    activar: texto(d, "catalogo.opciones.activar"),
    desactivado: texto(d, "catalogo.estado.desactivado"),
  };
}

/** «Se usa en 4 platos» (o «Se usa en 1 plato»): la cuenta la hace el servidor, acá solo se elige el texto. */
export function armarLaFichaDeLaFila(
  ficha: FichaDeLaPantalla | null | undefined,
  d: DiccionarioResuelto,
): FichaDeLaFilaArmada | null {
  if (ficha === null || ficha === undefined) return null;
  return {
    usaEn:
      ficha.usos === 1
        ? texto(d, "catalogo.opciones.se_usa_en_uno")
        : texto(d, "catalogo.opciones.se_usa_en", { cantidad: String(ficha.usos) }),
    activa: ficha.activa,
    version: ficha.version,
  };
}

/** El rótulo de solo lectura de la opción: `null` si la opción todavía no se guardó (una fila nueva no tiene receta que mostrar). */
export function armarElRotuloDeLaReceta(
  llevaReceta: boolean | undefined,
  d: DiccionarioResuelto,
): Readonly<{ texto: string; lleva: boolean }> | null {
  if (llevaReceta === undefined) return null;
  return {
    texto: texto(
      d,
      llevaReceta ? "catalogo.opciones.lleva_receta" : "catalogo.opciones.sin_receta",
    ),
    lleva: llevaReceta,
  };
}

/** Lo que lleva una fila sin guardar: sin descripción, sin ficha y sin receta que mostrar. */
export const FILA_NUEVA = {
  nombre: "",
  recargo: "0.00",
  descripcion: "",
  ficha: null,
  receta: null,
} as const;

import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS «VERSIONES DE LA RECETA» y «COMPARAR» (DDD:174: toda pantalla nueva nace con ficha). Dos rutas, ambas de solo lectura: las versiones (`/catalogo/recetas/[productoId]/versiones`) y
 * comparar dos de ellas (`/catalogo/recetas/[productoId]/versiones/comparar?desde=&hasta=`). Se llega desde «Versiones» en la ficha de la receta y, desde la lista, con «Comparar» de cada versión (con la anterior) y
 * con «Comparar» del aviso «La central cambió». La comprueba `test/web/ficha-de-versiones-de-receta.test.ts` contra el catálogo de textos. No crea acciones ni permisos: mirar es de `stock.ver` y los costos de
 * `costos.ver` (lo decide la consulta). Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`receta.html`, aprobada el 09/11/2026; la maqueta manda: cada desvío es un SUPUESTO, DEC-PRO-007, a confirmar por el dueño):
 *  1. Las versiones son las de la receta de la CENTRAL. La ficha de una receta PROPIA no ofrece «Versiones» (la lista de las propias de una sucursal es otro tramo). Revertirlo cuesta una consulta nueva y la fila de la ficha.
 *  2. Comparar lista cada ingrediente que se agregó, se quitó o cambió con una marca («Agregado», «Quitado», «Cambió») y, debajo, cómo estaba y cómo está («Antes Bruto 0,1 Kilogramo · Merma 5 % → ahora Bruto 0,2 Kilogramo · Merma 5 %»,
 *     con «—» del lado donde no estaba; el dueño aprobó «Antes» y «ahora» el 02/12/2026, DEC-PRO-008). Sin el costo por línea de la maqueta ni la nota «Los costos se muestran con los precios de hoy.» (sin fila de aprobación).
 *  3. «Comparar con la anterior» de la maqueta es «Comparar» (texto ya aprobado); el costo de cada lado es «Costo antes» y «Costo ahora» (aprobados el 14/11/2026), no «Costo versión N».
 *  4. Sin costo en alguna de las dos versiones, el costo antes, ahora y la diferencia dicen «Sin costo» (nunca cero ni un valor parcial).
 *  5. Todo rechazo (dirección mal escrita, versión inexistente, producto ajeno, sin permiso) sale con el mensaje genérico aprobado; no hay texto por motivo (Interfaz sobria).
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type EnlaceDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  /** Solo navega: no envía ninguna acción. */
  navega: string;
}>;

export type FichaDeVersionesDeReceta = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** Lo que se puede tocar: enlaces de solo lectura, sin permiso propio (el servidor decide al abrir cada pantalla). */
  enlaces: readonly EnlaceDeFicha[];
  /** El rechazo sale con el mensaje genérico aprobado. */
  estados: Readonly<Record<"VACIA" | "SIN_CAMBIOS" | "ERROR", ClaveDeTexto | null>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: textos del prototipo aprobado `receta.html` (09/11/2026; «Versiones», «Comparar», «Versión», «vigente», «Costo antes», «Costo ahora», «Diferencia», «Sin costo»); los cuatro nuevos, aceptación del orquestador por delegación de textos (DDD:173)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta receta.html (vVersiones, vComparar); 11-especificaciones/conceptos/version-de-la-receta.md; decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-PRO-007",
};
const MODELO = "apps/web/ui/plantillas/recetas/modelo-de-versiones.ts";

export const FICHA_DE_VERSIONES_DE_RECETA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/recetas/[productoId]/versiones/page.tsx",
    "apps/web/app/s/app/(operacion)/catalogo/recetas/[productoId]/versiones/comparar/page.tsx",
    "apps/web/servidor/recetas.ts",
    "apps/web/ui/plantillas/recetas/PantallaDeVersionesDeReceta.tsx",
    "apps/web/ui/plantillas/recetas/PantallaDeCompararVersiones.tsx",
    MODELO,
  ],
  rutas: [
    "/catalogo/recetas/[productoId]/versiones",
    "/catalogo/recetas/[productoId]/versiones/comparar",
  ],
  enlaces: [
    {
      id: "versiones",
      texto: "receta.edicion.versiones",
      navega: "/catalogo/recetas/[productoId]/versiones",
    },
    {
      id: "comparar-con-la-anterior",
      texto: "receta.edicion.comparar",
      navega: "/catalogo/recetas/[productoId]/versiones/comparar?desde=<N-1>&hasta=<N>",
    },
    {
      id: "comparar-la-central",
      texto: "receta.edicion.comparar",
      navega:
        "/catalogo/recetas/[productoId]/versiones/comparar?desde=<origen de la propia>&hasta=<última de la central>",
    },
  ],
  estados: { VACIA: null, SIN_CAMBIOS: "receta.comparar.sin_cambios", ERROR: null },
  textos: {
    "receta.edicion.versiones": {
      usos: ["título de la pantalla de versiones y enlace de la ficha de la receta"],
      fuente: DE_LA_MAQUETA,
    },
    "receta.edicion.comparar": {
      usos: [
        "título de la pantalla de comparar y enlace de cada versión y del aviso «La central cambió»",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "receta.ficha.version": {
      usos: ["«Versión N · vigente» y «Versión A → B»"],
      fuente: DE_LA_MAQUETA,
    },
    "receta.ficha.vigente": { usos: ["marca de la versión más nueva"], fuente: DE_LA_MAQUETA },
    "receta.edicion.costo_antes": {
      usos: ["costo de la primera versión comparada"],
      fuente: DE_LA_MAQUETA,
    },
    "receta.edicion.costo_ahora": {
      usos: ["costo de la segunda versión comparada"],
      fuente: DE_LA_MAQUETA,
    },
    "receta.edicion.diferencia": {
      usos: ["lo que cambia el costo entre las dos"],
      fuente: DE_LA_MAQUETA,
    },
    "receta.comparar.agregado": {
      usos: [`marca de un ingrediente nuevo (${MODELO})`],
      fuente: DE_LA_MAQUETA,
    },
    "receta.comparar.quitado": {
      usos: [`marca de un ingrediente que ya no está (${MODELO})`],
      fuente: DE_LA_MAQUETA,
    },
    "receta.comparar.cambio": {
      usos: [`marca de un ingrediente con otra cantidad o merma (${MODELO})`],
      fuente: DE_LA_MAQUETA,
    },
    "receta.comparar.antes": {
      usos: [`primera mitad del detalle de un ingrediente que cambió (${MODELO})`],
      fuente: DE_LA_MAQUETA,
    },
    "receta.comparar.ahora": {
      usos: [`segunda mitad del detalle de un ingrediente que cambió (${MODELO})`],
      fuente: DE_LA_MAQUETA,
    },
    "receta.ficha.bruto": { usos: ["«Bruto» en el detalle de cada lado"], fuente: DE_LA_MAQUETA },
    "receta.ficha.merma": { usos: ["«Merma» en el detalle de cada lado"], fuente: DE_LA_MAQUETA },
    "receta.comparar.sin_cambios": {
      usos: ["cuerpo de comparar cuando nada cambió"],
      fuente: DE_LA_MAQUETA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVersionesDeReceta;

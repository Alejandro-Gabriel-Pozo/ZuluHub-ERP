import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE LAS OPCIONES DE UN PRODUCTO (solapa «Opciones»; DDD:174: toda pantalla nace con ficha). Cuatro rutas bajo la ficha del producto: la lista de sus grupos, editar un
 * grupo, agregar un grupo y la variante (la medida). Es solo una declaración: la comprueba `test/web/ficha-de-opciones.test.ts` contra el catálogo de textos y el de permisos. No crea acciones ni
 * permisos (escribir pide `opciones.editar`; la variante pide además `variantes.editar`). Los campos y sus datos son los de los caminos `guardar-grupo-de-opciones` y `guardar-variante-de-producto`
 * (no se repiten acá). La pantalla de «Qué consume» (`/opciones/[grupoId]/consumo`) tiene su propia ficha pendiente: no entra acá.
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * LO QUE SUMA LA MAQUETA «OPCIONES DEL ADMINISTRADOR» (versión 3, aprobada por el dueño el 02/12/2026 con «Aprobado», sus cuatro supuestos y los nueve textos nuevos; DEC-CAT-024 sobre DEC-CAT-021, 022 y 023):
 *  1. «Descripción» en cada opción de un grupo (hasta 120): edita la FICHA de la opción, una por empresa, grupo y nombre; la leen todos los platos que la usan («Se usa en N platos»). Al guardar, si ya hay una
 *     ficha con ese grupo y nombre se la vincula en vez de crear otra; «Desactivar» y «Activar» la apagan o la prenden sin perderla ni desvincularla. La variante no lleva descripciones.
 *  2. «Aparece en la guía» en cada grupo (la guía de la carta junta solo los grupos marcados); nunca se ofrece en la variante (la casilla se ve apagada y desmarcada). La lista suma la insignia «En la guía».
 *  3. «Lleva receta» o «Sin receta» en cada opción guardada: solo lectura, derivado del consumo cargado (DEC-CAT-022); para cambiarlo se usa «Qué consume».
 *  4. UN solo «Guardar» por grupo, una sola acción de servidor, todo o nada (opciones, guía y fichas en una transacción, con control de versión): decisión de ingeniería del 02/12/2026.
 *
 * DIFERENCIAS CON LA MAQUETA (cada desvío con su motivo; la maqueta manda salvo lo que sigue):
 *  1. Sin permiso (`opciones.editar`) los botones se ven APAGADOS, pero los campos no se apagan: así es el resto del formulario desde su primera versión y una pantalla terminada no cambia por mostrar lo que el
 *     servidor va a rechazar (Interfaz sobria). Decide el servidor al guardar. Revertirlo es una línea por campo.
 *  2. La descripción es un campo de UNA línea, no una caja de dos renglones: el texto de la ficha es de una línea (la primitiva la rechaza con saltos de línea) y el navegador ya impide escribirlos.
 *  3. El contador «12 / 120» sale del largo de la primitiva (una regla, un lugar) y no es un texto del catálogo: son dos números.
 *
 * FUERA DE ALCANCE (no hecho a propósito; lo aprobado es la maqueta v3, sus cuatro supuestos y sus textos nuevos):
 *  - Una pantalla aparte para ver o administrar todas las fichas de la empresa (supuesto 1 de la maqueta).
 *  - «Lleva receta» en la lista de opciones (supuesto 4): solo se ve al editar el grupo.
 *  - Guía o descripciones en la variante (medida): no se ofrecen; la variante sigue por su acción de hoy (`editarOpciones`).
 *  - Un aviso o una ayuda sobre la descripción compartida cuando el nombre coincide con una ficha ya existente al crear un grupo: no se agrega nada.
 *  - Alérgenos, fotos u otros datos de la ficha: sin datos confirmados no se agrega nada (DEC-CAT-021).
 *  - La pantalla de «Qué consume»: no se toca (sigue con su ficha pendiente).
 *  - Apagar los campos cuando falta el permiso: no se cambia el resto del formulario (diferencia 1).
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón sale apagado; no se esconde. */
  sinPermiso: "APAGADO";
}>;

export type FichaDeOpciones = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  /** Los textos de los campos, por el campo del formulario. */
  rotulos: Readonly<Record<string, ClaveDeTexto>>;
  estados: Readonly<Record<"ERROR" | "ERROR_DE_DESCRIPCION" | "OTRA_PERSONA_CAMBIO", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_COBERTURA: FuenteDeTexto = {
  decidio:
    "el dueño, 17/12/2026 (respuesta a la decisión B2: «Sí a las dos», avisos de un insumo sin artículo ni receta); la redacción la aceptó Padre el 17/12/2026 (delegación, fila 173); DEC-STK-026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-12.md (respuesta del dueño del 17/12/2026, relevada por Padre); DEC-STK-026",
};
const MAQUETA_V3: FuenteDeTexto = {
  decidio:
    "el dueño, 02/12/2026 («Aprobado»: la maqueta «Opciones del administrador» versión 3, sus cuatro supuestos y los nueve textos nuevos); por delegación (filas 173 y 174) el orquestador acepta el inventario y la ficha",
  donde:
    "maqueta «Opciones del administrador» v3 (artifact aprobado el 02/12/2026); DEC-CAT-021, DEC-CAT-022, DEC-CAT-023 y DEC-CAT-024",
};
const YA_APROBADO: FuenteDeTexto = {
  decidio:
    "el dueño, 09/11/2026 y 12/11/2026 (maqueta de productos aprobada), con la regla «manda la maqueta»; por delegación (fila 173) el orquestador acepta los textos ya aprobados",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta productos.html (solapa «Opciones», tabla «Textos nuevos»); DEC-0731 y DEC-0797",
};
const PAGINAS = "apps/web/app/s/app/(operacion)/catalogo/productos/[id]/opciones";
const USO = "apps/web/ui/plantillas/catalogo/";

export const FICHA_DE_OPCIONES = {
  archivos: [
    `${PAGINAS}/page.tsx`,
    `${PAGINAS}/[grupoId]/page.tsx`,
    `${PAGINAS}/nuevo/page.tsx`,
    `${PAGINAS}/variante/page.tsx`,
    "apps/web/app/s/app/acciones-de-opciones.ts",
    "apps/web/servidor/opciones.ts",
    "src/composicion/opciones-web.ts",
    "src/composicion/entradas-de-opciones.ts",
    `${USO}PantallaDeOpciones.tsx`,
    `${USO}FormularioDeGrupoDeOpciones.cliente.tsx`,
    `${USO}HojaDeCopiaDeOpciones.cliente.tsx`,
    `${USO}modelo-de-opciones.ts`,
    `${USO}modelo-de-ficha-de-opcion.ts`,
  ],
  rutas: [
    "/catalogo/productos/[id]/opciones",
    "/catalogo/productos/[id]/opciones/[grupoId]",
    "/catalogo/productos/[id]/opciones/nuevo",
    "/catalogo/productos/[id]/opciones/variante",
  ],
  botones: [
    {
      id: "copiar-de-otro-producto",
      texto: "catalogo.opciones.copiar_de_otro",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-grupo",
      texto: "catalogo.opciones.agregar_grupo",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "editar",
      texto: "catalogo.accion.editar",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-variante",
      texto: "catalogo.opciones.agregar_variante",
      hace: { envia: "variantes.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "que-consume",
      texto: "catalogo.consumo.que_consume",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-opcion",
      texto: "catalogo.opciones.agregar_opcion",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar-ficha",
      texto: "catalogo.accion.desactivar",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "activar-ficha",
      texto: "catalogo.opciones.activar",
      hace: { envia: "opciones.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  rotulos: {
    nombre: "catalogo.dato.nombre",
    esTamano: "catalogo.opciones.es_la_medida",
    esObligatorio: "catalogo.opciones.obligatorio",
    admiteVarias: "catalogo.opciones.varias",
    fueraDeLaCarta: "catalogo.opciones.no_figura",
    apareceEnLaGuia: "catalogo.opciones.aparece_en_la_guia",
    recargo: "catalogo.opciones.recargo",
    descripcion: "catalogo.opciones.descripcion",
  },
  // La descripción larga sale bajo su campo; la versión vieja y todo otro rechazo salen debajo, con el patrón común.
  estados: {
    ERROR: "catalogo.error.accion_no_permitida",
    ERROR_DE_DESCRIPCION: "catalogo.error.descripcion_larga",
    OTRA_PERSONA_CAMBIO: "catalogo.error.otra_persona_cambio_las_opciones",
  },
  textos: {
    "stock.cobertura.al_cargar": {
      usos: [
        "aviso de la pantalla «Qué consume» (ficha pendiente) tras guardar: insumos sin artículo ni receta, que no descuentan al vender; solo para gerente y administrador (stock.ver_cobertura_de_consumo; DEC-STK-027); el guardado no se frena",
      ],
      fuente: DE_LA_COBERTURA,
    },
    "catalogo.opciones.descripcion": {
      usos: ["rótulo de la descripción de cada opción de un grupo (no de la variante)"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.aparece_en_la_guia": {
      usos: ["casilla del grupo, antes de las opciones; apagada y desmarcada en la variante"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.en_la_guia": {
      usos: ["insignia de la tarjeta de un grupo que aparece en la guía, en la lista"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.lleva_receta": {
      usos: ["rótulo de solo lectura de una opción guardada con consumo cargado"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.sin_receta": {
      usos: ["rótulo de solo lectura de una opción guardada sin consumo cargado"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.se_usa_en": {
      usos: ["bajo la descripción, con la cantidad de opciones que usan la ficha (más de una)"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.se_usa_en_uno": {
      usos: ["bajo la descripción, si solo esta opción usa la ficha"],
      fuente: MAQUETA_V3,
    },
    "catalogo.opciones.activar": {
      usos: ["botón de la ficha de una opción desactivada"],
      fuente: MAQUETA_V3,
    },
    "catalogo.error.descripcion_larga": {
      usos: ["error bajo el campo de la descripción"],
      fuente: MAQUETA_V3,
    },
    "catalogo.error.otra_persona_cambio_las_opciones": {
      usos: ["rechazo por versión vieja al guardar, arriba del botón"],
      fuente: MAQUETA_V3,
    },
    "catalogo.dato.nombre": { usos: ["rótulo del grupo y de cada opción"], fuente: YA_APROBADO },
    "catalogo.opciones.es_la_medida": { usos: ["casilla de la variante"], fuente: YA_APROBADO },
    "catalogo.opciones.obligatorio": { usos: ["casilla del grupo"], fuente: YA_APROBADO },
    "catalogo.opciones.varias": { usos: ["casilla del grupo"], fuente: YA_APROBADO },
    "catalogo.opciones.no_figura": { usos: ["casilla del grupo"], fuente: YA_APROBADO },
    "catalogo.opciones.recargo": {
      usos: ["rótulo del recargo de cada opción"],
      fuente: YA_APROBADO,
    },
    "catalogo.opciones.copiar_de_otro": {
      usos: ["botón de la lista y título de su hoja"],
      fuente: YA_APROBADO,
    },
    "catalogo.opciones.agregar_grupo": {
      usos: ["botón de la lista y título de la pantalla de un grupo nuevo"],
      fuente: YA_APROBADO,
    },
    "catalogo.opciones.agregar_variante": {
      usos: ["botón de la lista sin variante y título de la pantalla de la variante nueva"],
      fuente: YA_APROBADO,
    },
    "catalogo.opciones.agregar_opcion": {
      usos: ["botón del formulario de un grupo"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.editar": {
      usos: ["botón de cada tarjeta y título de la pantalla de un grupo guardado"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.guardar": { usos: ["botón único del formulario"], fuente: YA_APROBADO },
    "catalogo.accion.desactivar": {
      usos: ["botón de la ficha de una opción activa"],
      fuente: YA_APROBADO,
    },
    "catalogo.consumo.que_consume": {
      usos: ["botón de la tarjeta de un grupo y de cada opción guardada"],
      fuente: YA_APROBADO,
    },
    "catalogo.error.accion_no_permitida": { usos: ["todo otro rechazo"], fuente: YA_APROBADO },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeOpciones;

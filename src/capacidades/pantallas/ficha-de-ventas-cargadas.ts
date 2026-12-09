import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE CONFIGURACIÓN DE «COMPROBANTES DE VENTA CARGADOS» (DDD:174: toda pantalla nueva nace con ficha; CVC-3a-2). Tres rutas, aceptadas por delegación (fila 174, DEC-CVC-034 y DEC-CVC-036):
 *  1. `/ventas-cargadas`: página anfitriona PROVISORIA con SOLO el botón «Administrar» y su panel lateral (`Superposicion`, propósito `detalle`), con las opciones «Puntos de venta externos» y «Conceptos»; cada una lleva a
 *     su pantalla y el panel se cierra al navegar. Vence en CVC-3b, que le suma la lista de comprobantes SIN tocar el botón. Es la única entrada del menú del módulo.
 *  2. `/ventas-cargadas/puntos-de-venta`: «Puntos de venta externos»: el alta (número, emisor como valor, sucursal y número inicial de cada tipo) y la lista con «Activo» o «Desactivado».
 *  3. `/ventas-cargadas/conceptos`: «Conceptos»: el alta («Nuevo concepto» y «Alícuota por defecto») y la lista «Conceptos de la empresa» con «Desactivar».
 * Sin permiso nuevo: las tres se ven con `ventas_cargadas.ver` (los tres roles, DEC-CVC-034; el operador las ve de SOLO LECTURA); las escrituras y sus formularios solo con `ventas_cargadas.administrar_puntos_de_venta` o
 * `ventas_cargadas.administrar_conceptos` (gerente y administrador; sin ellas no se dibujan). El módulo sigue `en_desarrollo`: hasta que el dueño lo abra el servidor rechaza todo y nadie ve la entrada del menú.
 * La comprueba `test/web/ficha-de-ventas-cargadas.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * SUPUESTOS (DEC-CVC-034; ficha CVC-3a-2, S-1 a S-6, más los del PR): cada opción abre una página completa (S-1); las rutas son las de arriba (S-2); la lista vacía de puntos no lleva texto ni botón «Volver» (S-3); la visibilidad
 * es por `ventas_cargadas.ver` (S-4); tocar afuera NO cierra el panel (S-5); al navegar el panel se cierra (S-6); el emisor del alta es el principal activo de la empresa.
 * NO ESTÁN (no hay texto aprobado): un botón de alta propio, Desactivar, Reactivar y Corregir número inicial de un punto, el texto de la lista vacía de puntos, el rechazo de un número repetido entre externos,
 * Reactivar y renombrar un concepto.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    Readonly<{ navega: string }> | Readonly<{ abre: string }> | Readonly<{ envia: ClaveAccion }>;
  /** El botón ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "AUSENTE";
  /** La acción que lo ofrece. */
  permiso: ClaveAccion;
}>;
type PantallaDeFicha = Readonly<{
  id: string;
  ruta: string;
  titulo: ClaveDeTexto;
  /** La acción que exige la lectura de la pantalla. */
  acceso: ClaveAccion;
  /** Hasta cuándo vale tal cual (solo la página provisoria): el tramo que la completa. */
  provisoriaHasta?: "CVC-3b";
}>;

export type FichaDeVentasCargadas = Readonly<{
  archivos: readonly string[];
  pantallas: readonly PantallaDeFicha[];
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado (salvo los avisos con texto propio de la maqueta). */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para el inventario de textos de CVC-3a-2",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3a-2-administrar-puntos-de-venta-y-conceptos.md; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-012.json y DEC-CVC-034.json",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`caja.accion.guardar`, `caja.accion.desactivar` y `caja.estado.*` en src/capacidades/vocabulario/catalogo-caja.ts; `sucursal.etiqueta`; `vidriera.producto.cerrar`; `roles.modulo.venta_sin_emision`)",
};
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts";

export const FICHA_DE_VENTAS_CARGADAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/conceptos/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas-cargadas/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas-cargadas/puntos-de-venta/page.tsx",
    "apps/web/app/s/app/acciones-de-ventas-cargadas.ts",
    "apps/web/servidor/ofertas-de-venta_sin_emision.ts",
    "apps/web/servidor/ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeAltaDePunto.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeNuevoConcepto.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeComprobantesDeVentaCargados.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeConceptosDeVentaCargada.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDePuntosDeVentaExternos.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-administrar",
      ruta: "/ventas-cargadas",
      titulo: "roles.modulo.venta_sin_emision",
      acceso: "ventas_cargadas.ver",
      provisoriaHasta: "CVC-3b",
    },
    {
      id: "ventas-cargadas-puntos-de-venta",
      ruta: "/ventas-cargadas/puntos-de-venta",
      titulo: "ventas_cargadas.puntos.titulo",
      acceso: "ventas_cargadas.ver",
    },
    {
      id: "ventas-cargadas-conceptos",
      ruta: "/ventas-cargadas/conceptos",
      titulo: "ventas_cargadas.conceptos.titulo",
      acceso: "ventas_cargadas.ver",
    },
  ],
  botones: [
    {
      id: "administrar",
      texto: "ventas_cargadas.accion.administrar",
      hace: { abre: "el panel lateral con las opciones «Puntos de venta externos» y «Conceptos»" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.ver",
    },
    {
      id: "opcion-puntos-de-venta-externos",
      texto: "ventas_cargadas.puntos.titulo",
      hace: { navega: "/ventas-cargadas/puntos-de-venta" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.ver",
    },
    {
      id: "opcion-conceptos",
      texto: "ventas_cargadas.conceptos.titulo",
      hace: { navega: "/ventas-cargadas/conceptos" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.ver",
    },
    {
      id: "guardar-punto",
      texto: "caja.accion.guardar",
      hace: { envia: "ventas_cargadas.administrar_puntos_de_venta" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.administrar_puntos_de_venta",
    },
    {
      id: "guardar-concepto",
      texto: "caja.accion.guardar",
      hace: { envia: "ventas_cargadas.administrar_conceptos" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.administrar_conceptos",
    },
    {
      id: "desactivar-concepto",
      texto: "caja.accion.desactivar",
      hace: { envia: "ventas_cargadas.administrar_conceptos" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.administrar_conceptos",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.modulo.venta_sin_emision": {
      usos: [USO, "título de la página, fila única del menú del módulo y grupo del rol"],
      fuente: YA_EXISTENTE,
    },
    "ventas_cargadas.accion.administrar": {
      usos: [USO, "botón de la página anfitriona y título de su panel lateral"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.titulo": {
      usos: [USO, "título de la pantalla de puntos de venta externos y su opción del panel"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.alta_titulo": {
      usos: [USO, "encabezado del formulario de alta de un punto"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.numero": {
      usos: [USO, "rótulo del campo número del punto"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.emisor": {
      usos: [USO, "rótulo del emisor, en el alta y en cada punto de la lista"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.una_sola_sucursal": {
      usos: [USO, "ayuda del selector de sucursal"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.puntos.numero_inicial": {
      usos: [USO, "rótulo del número inicial de cada tipo, con el nombre que arma Facturación"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.titulo": {
      usos: [USO, "título de la pantalla de conceptos y su opción del panel"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.nuevo": {
      usos: [USO, "rótulo del campo del nombre de un concepto nuevo"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.de_la_empresa": {
      usos: [USO, "encabezado de la lista de conceptos"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.alicuota_por_defecto": {
      usos: [USO, "rótulo del selector de alícuota de un concepto nuevo"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.alicuota_en_lista": {
      usos: [
        USO,
        "la alícuota de cada concepto de la lista, con el valor que trae `catalogo.alicuota.*`",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.conceptos.vacio": {
      usos: [USO, "lista de conceptos vacía (solo quien puede crearlos)"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.error.concepto_ya_existe": {
      usos: [
        "el alta de un concepto cuyo nombre ya está en uso (`VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE`)",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.guardar": {
      usos: [USO, "botón «Guardar» de las dos altas"],
      fuente: YA_EXISTENTE,
    },
    "caja.accion.desactivar": {
      usos: [USO, "botón de cada concepto activo"],
      fuente: YA_EXISTENTE,
    },
    "caja.estado.activo": { usos: [USO, "marca de un punto activo"], fuente: YA_EXISTENTE },
    "caja.estado.desactivado": {
      usos: [USO, "marca de un punto o concepto desactivado"],
      fuente: YA_EXISTENTE,
    },
    "sucursal.etiqueta": { usos: [USO, "rótulo del selector de sucursal"], fuente: YA_EXISTENTE },
    "vidriera.producto.cerrar": {
      usos: [USO, "botón de cerrar del panel de «Administrar»"],
      fuente: YA_EXISTENTE,
    },
    "selector.elegir_una_opcion": {
      usos: [USO, "opción vacía del selector de sucursal"],
      fuente: YA_EXISTENTE,
    },
    "ventas_cargadas.error.accion_no_permitida": {
      usos: [
        "cualquier rechazo del servidor y quien no tiene permiso (el genérico, interfaz sobria)",
      ],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVentasCargadas;

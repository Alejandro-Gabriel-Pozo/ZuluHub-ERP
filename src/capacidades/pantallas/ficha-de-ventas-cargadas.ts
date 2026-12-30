import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE «COMPROBANTES DE VENTA CARGADOS» (DDD:174: toda pantalla nueva nace con ficha; CVC-3a-2 y CVC-3b-2). Cuatro rutas, aceptadas por delegación (fila 174, DEC-CVC-034, DEC-CVC-036 y la ficha CVC-3b):
 *  1. `/ventas-cargadas`: LA LISTA de comprobantes cargados (CVC-3b-2; ya no es provisoria: DEC-CVC-036 vencía en 3b) con el botón «Administrar» y su panel lateral (`Superposicion`, propósito `detalle`) de 3a-2 arriba, SIN
 *     cambios, y los filtros (sucursal solo si la persona tiene más de una, punto de venta externo, desde, hasta y estado) que actúan al cambiar, sin botón «Aplicar». El más nuevo primero. Cada tarjeta lleva al detalle.
 *     Es la única entrada del menú del módulo.
 *  1b. `/ventas-cargadas/{id}`: el DETALLE de un comprobante, de solo lectura, sin botones (corregir y anular son de 3d) y sin «Volver».
 *  2. `/ventas-cargadas/puntos-de-venta`: «Puntos de venta externos»: el alta (número, emisor como valor, sucursal y número inicial de cada tipo) y la lista con «Activo» o «Desactivado».
 *  3. `/ventas-cargadas/conceptos`: «Conceptos»: el alta («Nuevo concepto» y «Alícuota por defecto») y la lista «Conceptos de la empresa» con «Desactivar».
 * Sin permiso nuevo: las tres se ven con `ventas_cargadas.ver` (los tres roles, DEC-CVC-034; el operador las ve de SOLO LECTURA); las escrituras y sus formularios solo con `ventas_cargadas.administrar_puntos_de_venta` o
 * `ventas_cargadas.administrar_conceptos` (gerente y administrador; sin ellas no se dibujan). El módulo es `disponible` desde el 09/12/2026 (DEC-CVC-043): solo lo ve la empresa que lo activa desde la consola; sin eso el servidor lo rechaza y la entrada del menú no se ofrece.
 * CVC-3, EL SELECTOR DE COBROS (sin rutas nuevas): «Elegir cobros» en la carga, la corrección y el detalle abre la hoja «Cobros para vincular»; el detalle muestra «Cobros vinculados» y «Desvincular» con motivo (gerente y
 * administrador); la lista marca «Sin cobro vinculado». En una nota de crédito no se ofrece (DEC-CVC-066). No están el filtro ni la línea de cliente o «Pagó» de la maqueta (la lectura no tiene la fuente).
 * La comprueba `test/web/ficha-de-ventas-cargadas.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 * SUPUESTOS DE 3b-2 (DEC-CVC-038 y DEC-CVC-039): la lista vacía no lleva texto (S-4); los filtros actúan al cambiar (S-2); el detalle muestra el medio de pago guardado, sin cobros vinculados (S-5); los tres tipos nuevos (tique
 * factura A, tique y factura T) se rotulan con el nombre oficial de ARCA y muestran SOLO el total (S-6, pendiente del dueño); el punto de venta se escribe en cinco dígitos, como Facturación; un comprobante pendiente de
 * completar no lleva marca de estado (no hay texto aprobado); el detalle no muestra el CAE ni el neto y el IVA (la ficha §3 no los lista) ni «Anulado por…» (sin texto aprobado).
 * SUPUESTOS DE 3a-2 (DEC-CVC-034; ficha CVC-3a-2, S-1 a S-6, más los del PR): cada opción abre una página completa (S-1); las rutas son las de arriba (S-2); la lista vacía de puntos no lleva texto ni botón «Volver» (S-3); la visibilidad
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
const USO_DE_LA_LISTA = "apps/web/ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados.ts";
const DE_LA_LISTA: FuenteDeTexto = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para los diez textos de la lista y el detalle de CVC-3b-2",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3b-lista-y-detalle-de-comprobantes-de-venta-cargados.md §6; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-038.json",
};
/** Un rótulo del detalle de CVC-3b-3 que ya existía en Facturación (sin texto nuevo). */
const rotuloDelDetalle = (que: string) => ({
  usos: [`rótulo de ${que} en el detalle de un comprobante cargado`],
  fuente: YA_EXISTENTE,
});
const USO_DE_LOS_COBROS = "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts";
const DEL_SELECTOR: FuenteDeTexto = {
  decidio:
    "el dueño (maqueta v14, DEC-CVC-012 y DEC-CVC-015) y, los que la maqueta no redacta, el orquestador por la delegación de textos (DEC-CVC-065)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md §6; arquitectura/decisiones/registro/DEC-CVC-065.json",
};
const delSelector = (que: string) => ({
  usos: [USO_DE_LOS_COBROS, que],
  fuente: DEL_SELECTOR,
});
const DEL_NETO: FuenteDeTexto = {
  decidio:
    "el orquestador por la delegación del dueño del 15/11/2026 (fila 173): el texto «Neto gravado» del detalle de CVC-3b-3, que rotula un importe ya guardado",
  donde:
    "Pedernal-docs decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-042.json",
};
const DEL_TIPO: FuenteDeTexto = {
  decidio:
    "el dueño (DEC-CVC-039, 09/12/2026, vía el orquestador): los nombres «Tique factura A», «Tique» y «Factura T» de los códigos 81, 83 y 195, que reemplazan al supuesto del nombre oficial de ARCA (S-6 de la ficha CVC-3b)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3b-lista-y-detalle-de-comprobantes-de-venta-cargados.md §4 y §7; arquitectura/decisiones/registro/DEC-CVC-039.json (CONFIRMADA)",
};

export const FICHA_DE_VENTAS_CARGADAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/conceptos/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas-cargadas/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas-cargadas/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas-cargadas/puntos-de-venta/page.tsx",
    "apps/web/app/s/app/acciones-de-ventas-cargadas.ts",
    "apps/web/servidor/ofertas-de-venta_sin_emision.ts",
    "apps/web/servidor/cobros-de-ventas-cargadas.ts",
    "apps/web/servidor/clientes-de-ventas-cargadas.ts",
    "apps/web/servidor/ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/CobrosDelDetalle.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/CobrosDelFormulario.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/SelectorDeCobros.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-cobros.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts",
    "apps/web/ui/plantillas/ventas-cargadas/FiltrosDeLaLista.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeAltaDePunto.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeNuevoConcepto.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/ListaDeComprobantesCargados.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeComprobantesDeVentaCargados.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeConceptosDeVentaCargada.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDePuntosDeVentaExternos.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDelComprobanteCargado.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-comprobantes-cargados.ts",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-administrar",
      ruta: "/ventas-cargadas",
      titulo: "roles.modulo.venta_sin_emision",
      acceso: "ventas_cargadas.ver",
    },
    {
      id: "ventas-cargadas-detalle",
      ruta: "/ventas-cargadas/{id}",
      titulo: "roles.modulo.venta_sin_emision",
      acceso: "ventas_cargadas.ver",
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
      id: "tarjeta-de-un-comprobante",
      texto: "roles.modulo.venta_sin_emision",
      hace: { navega: "/ventas-cargadas/{id}" },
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
    {
      id: "elegir-cobros",
      texto: "ventas_cargadas.cobros.elegir",
      hace: { abre: "la hoja «Cobros para vincular»" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.vincular_cobros",
    },
    {
      id: "vincular-cobros",
      texto: "ventas_cargadas.cobros.vincular",
      hace: { envia: "ventas_cargadas.vincular_cobros" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.vincular_cobros",
    },
    {
      id: "desvincular-cobro",
      texto: "ventas_cargadas.cobros.desvincular",
      hace: { envia: "ventas_cargadas.corregir" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.corregir",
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
      usos: ["el alta de un concepto con nombre repetido (`VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE`)"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.error.numero_repetido": {
      usos: ["la carga con un número ya cargado (`VENTA_SIN_EMISION_NUMERO_YA_CARGADO`)"],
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
    "ventas_cargadas.lista.reemplazada_por": {
      usos: [USO_DE_LA_LISTA, "tarjeta anulada y detalle: «Reemplazada por la {numero}»"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.lista.sobre_la_factura": {
      usos: [USO_DE_LA_LISTA, "tarjeta y detalle de una nota: «Sobre la factura {numero}»"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.filtro.punto_de_venta": {
      usos: [USO_DE_LA_LISTA, "rótulo del filtro de punto de venta externo"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.estado.cargado": {
      usos: [USO_DE_LA_LISTA, "opción del filtro Estado y marca de la tarjeta"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.notas_sobre_la_factura": {
      usos: [USO_DE_LA_LISTA, "encabezado de las notas en el detalle"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.historia": {
      usos: [USO_DE_LA_LISTA, "encabezado de la historia en el detalle"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.reemplaza_a": {
      usos: [USO_DE_LA_LISTA, "historia: «Reemplaza a la {numero}»"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.neto_gravado": {
      usos: [USO_DE_LA_LISTA, "rótulo del neto gravado en el detalle"],
      fuente: DEL_NETO,
    },
    "ventas_cargadas.detalle.medio_de_pago": {
      usos: [USO_DE_LA_LISTA, "rótulo del medio de pago guardado en el detalle"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.registrado_por": {
      usos: [USO_DE_LA_LISTA, "historia: quién y cuándo lo cargó"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.detalle.corregido_por": {
      usos: [USO_DE_LA_LISTA, "historia: quién, cuándo y por qué lo corrigió"],
      fuente: DE_LA_LISTA,
    },
    "ventas_cargadas.tipo.tique_factura_a": {
      usos: [
        USO_DE_LA_LISTA,
        "nombre del tipo 81 en la lista y el detalle (DEC-CVC-039, pendiente del dueño)",
      ],
      fuente: DEL_TIPO,
    },
    "ventas_cargadas.tipo.tique": {
      usos: [
        USO_DE_LA_LISTA,
        "nombre del tipo 83 en la lista y el detalle (DEC-CVC-039, pendiente del dueño)",
      ],
      fuente: DEL_TIPO,
    },
    "ventas_cargadas.tipo.factura_t": {
      usos: [
        USO_DE_LA_LISTA,
        "nombre del tipo 195 en la lista y el detalle (DEC-CVC-039, pendiente del dueño)",
      ],
      fuente: DEL_TIPO,
    },
    "ventas_cargadas.cobros.titulo": delSelector("título de la sección de cobros en la carga"),
    "ventas_cargadas.cobros.elegir": delSelector("botón que abre la hoja"),
    "ventas_cargadas.cobros.para_vincular": delSelector("título de la hoja"),
    "ventas_cargadas.cobros.vincular": delSelector("botón de la hoja"),
    "ventas_cargadas.cobros.tipo": delSelector("filtro por tipo de cobro"),
    "ventas_cargadas.cobros.ingreso_de_dinero": delSelector("opción del filtro y tarjeta"),
    "ventas_cargadas.cobros.ticket": delSelector("opción del filtro"),
    "ventas_cargadas.cobros.ticket_numero": delSelector("tarjeta de un cobro de ticket"),
    "ventas_cargadas.cobros.ya_esta_en": delSelector("cobro que ya está en otra factura"),
    "ventas_cargadas.cobros.buscar": delSelector("campo de búsqueda"),
    "ventas_cargadas.cobros.sin_cobros": delSelector("carga sin cobros elegidos"),
    "ventas_cargadas.cobros.queda_sin_cobro": delSelector("bajo «Pendiente de cobro»"),
    "ventas_cargadas.cobros.medio_derivado": delSelector("medio que sale de los cobros"),
    "ventas_cargadas.cobros.diferencia_contra_la_caja": delSelector("aviso de la diferencia"),
    "ventas_cargadas.cobros.vinculados": delSelector("sección del detalle"),
    "ventas_cargadas.cobros.seleccionado": delSelector("suma de lo marcado"),
    "ventas_cargadas.cobros.total_de_la_factura": delSelector("línea de la diferencia"),
    "ventas_cargadas.cobros.diferencia": delSelector("línea de la diferencia"),
    "ventas_cargadas.cobros.desvincular": delSelector("botón del detalle"),
    "ventas_cargadas.cobros.suma": delSelector("suma de los cobros del detalle"),
    "ventas_cargadas.cobros.vacio": delSelector("hoja sin cobros"),
    "ventas_cargadas.lista.sin_cobro_vinculado": delSelector("marca de una factura sin cobro"),
    "ventas_cargadas.error.cobro_ya_vinculado": delSelector("rechazo al vincular un cobro tomado"),
    "ventas_cargadas.error.cobro_en_nota_de_credito": delSelector("rechazo en una nota de crédito"),
    "ventas_cargadas.error.unico_cobro": delSelector("el último cobro de una factura"),
    "fiscal.pantalla.consumidor_final": {
      usos: [USO_DE_LA_LISTA, "cliente de una tarjeta sin receptor"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_fecha": {
      usos: [USO_DE_LA_LISTA, "rótulo de la fecha en el detalle"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_cliente": {
      usos: [USO_DE_LA_LISTA, "rótulo del cliente en el detalle"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_total": {
      usos: [USO_DE_LA_LISTA, "rótulo del total en el detalle"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.emitir_iva": rotuloDelDetalle("el IVA"),
    "fiscal.pantalla.anular_alicuota_no_gravado": rotuloDelDetalle("el importe no gravado"),
    "fiscal.pantalla.anular_alicuota_exento": rotuloDelDetalle("el importe exento"),
    "fiscal.pantalla.rotulo_cae": rotuloDelDetalle("el CAE"),
    "fiscal.pantalla.listado_rotulo_estado": {
      usos: [USO_DE_LA_LISTA, "rótulo del filtro Estado"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: [USO_DE_LA_LISTA, "rótulo del filtro Desde"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: [USO_DE_LA_LISTA, "rótulo del filtro Hasta"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_todos": {
      usos: [USO_DE_LA_LISTA, "opción «Todos» de los filtros"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: [USO_DE_LA_LISTA, "enlace de la página que sigue"],
      fuente: YA_EXISTENTE,
    },
    "error.fiscal_sucursal_no_elegida": {
      usos: ["la lista sin sucursal elegida (`FISCAL_SUCURSAL_NO_ELEGIDA`)"],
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

import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS «ÓRDENES DE COMPRA» (DDD:174: toda pantalla nueva nace con ficha; N4, tres vías). Tres rutas: la lista (`/compras/ordenes`), «Nueva orden» (`/compras/ordenes/nueva`) y el detalle de una orden
 * con «Pedir», «Anular» y «Recibir» (`/compras/ordenes/[id]`); «Recibir» abre `/compras/recepciones/recibir?orden=<id>` (la pantalla de recepciones, con la orden cargada: su ficha es `ficha-de-recepciones.ts`).
 * La comprueba `test/web/ficha-de-ordenes.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila
 * de menú que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`orden.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño, DDD:294). cada uno es un SUPUESTO (DEC-COM-018) a confirmar por el dueño (las preguntas pendientes van en el PR):
 *  1. La línea es un PRODUCTO con su cantidad en la unidad base y su precio opcional: sin descripción libre ni producto opcional (el servidor guarda solo producto; agregarlo es migración y modelo nuevo). Sin presentaciones
 *     ni peso variable (la pregunta 3 de la maqueta sigue abierta; el servidor ya guarda en unidad base).
 *  2. No se EDITA un borrador ni se CIERRA una orden con saldo desde esta pantalla (el servidor sí lo permite): un borrador equivocado se anula y se hace otro. Quedan en «Hallazgos aparte».
 *  3. «Nueva orden» guarda el borrador y abre su detalle, donde está «Pedir»; la maqueta tiene el formulario y el detalle en la misma pantalla. El botón del formulario es «Guardar» (texto ya aprobado).
 *  4. Los errores no tienen texto propio (Interfaz sobria): todo rechazo sale con el mensaje genérico aprobado, no los cinco textos de errores de la maqueta.
 *  5. Quién puede: lo que ya está en el servidor (gerente y administrador crean, piden y anulan; los tres roles ven; el operador ve la orden sin precios). Las órdenes PEDIDAS se ven en toda la empresa, para poder recibir donde llega la mercadería (dueño, 01/12/2026); borradores, cerradas y anuladas, solo con destino en el alcance. La ficha del concepto marca la asignación por rol como abierta.
 *  6. «Recibir» en el detalle de una orden PEDIDA abre el formulario de recibir con el proveedor y lo que falta recibir; recibir de más o de menos lo decide el servidor (sin confirmación de exceso en esta versión). Se recibe en cualquier sucursal con alcance de quien recibe (dueño, 01/12/2026): el destino de la orden es solo informativo.
 *  7. La orden es de las empresas con tres vías (la perilla del plan, `conciliacion_de_tres_vias`): sin ella la entrada del menú no se ofrece y el servidor no deja crear.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón no se ofrece (denegar por defecto); el servidor vuelve a decidir al actuar. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeOrdenes = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige la lectura de cada ruta. */
  accesos: Readonly<Record<string, ClaveAccion>>;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<
    Record<
      | "LISTA_CON_ORDENES"
      | "VACIA"
      | "BORRADOR"
      | "PEDIDA"
      | "CERRADA"
      | "ANULADA"
      | "SIN_RECIBIR"
      | "RECIBIDA_PARCIAL"
      | "RECIBIDA"
      | "SIN_PERMISO"
      | "ERROR",
      ClaveDeTexto
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LOS_BUSCADORES: FuenteDeTexto = {
  decidio: "el dueño, hoja 4 del 22/12/2026, «3. A» y «4. A» (DEC-COM-211)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-211.json (hoja 4 del dueño; todavía no está en Pedernal-docs)",
};

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: textos del prototipo aprobado `orden.html` (09/11/2026, ajustado el 18/11/2026, fila 285) y, para los nuevos («Orden»), aceptación del orquestador por delegación de textos (DDD:173)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta orden.html (tabla «Textos nuevos»); 11-especificaciones/conceptos/orden-de-compra.md; decisiones-del-dueno-2026-11.md filas 173 y 174",
};

export const FICHA_DE_ORDENES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/ordenes/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/ordenes/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/ordenes/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/recepciones/recibir/page.tsx",
    "apps/web/app/s/app/acciones-de-ordenes.ts",
    "apps/web/servidor/ordenes.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    "apps/web/ui/plantillas/compras/ordenes/AccionesDeLaOrden.cliente.tsx",
    "apps/web/ui/plantillas/compras/ordenes/PantallaDeDetalleDeOrden.tsx",
    "apps/web/ui/plantillas/compras/ordenes/PantallaDeListaDeOrdenes.tsx",
    "apps/web/ui/plantillas/compras/ordenes/PantallaDeNuevaOrden.cliente.tsx",
    "apps/web/ui/plantillas/compras/ordenes/modelo-de-nueva-orden.ts",
    "apps/web/ui/plantillas/compras/ordenes/modelo-de-ordenes.ts",
    "apps/web/ui/plantillas/compras/ordenes/resultado-de-orden.ts",
    "apps/web/ui/plantillas/compras/ordenes/textos-de-ordenes.ts",
    "src/composicion/entradas-de-ordenes.ts",
    "src/composicion/ordenes-web.ts",
  ],
  rutas: ["/compras/ordenes", "/compras/ordenes/nueva", "/compras/ordenes/[id]"],
  accesos: {
    "/compras/ordenes": "ordenes_de_compra.ver",
    "/compras/ordenes/nueva": "ordenes_de_compra.crear",
    "/compras/ordenes/[id]": "ordenes_de_compra.ver",
  },
  botones: [
    {
      id: "nueva-orden",
      texto: "compras.orden.nueva_orden",
      hace: { navega: "/compras/ordenes/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-borrador",
      texto: "catalogo.accion.guardar",
      hace: { envia: "ordenes_de_compra.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-linea",
      texto: "catalogo.accion.quitar",
      hace: { envia: "ordenes_de_compra.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pedir",
      texto: "compras.compra.pedir",
      hace: { envia: "ordenes_de_compra.pedir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-orden",
      texto: "ventas.ticket.anular",
      hace: { envia: "ordenes_de_compra.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-orden-confirmar",
      texto: "ventas.ticket.anular",
      hace: { envia: "ordenes_de_compra.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "recibir-contra-la-orden",
      texto: "compras.recepcion.recibir",
      hace: { navega: "/compras/recepciones/recibir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/compras/ordenes/[id]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pagina-siguiente",
      texto: "fiscal.pantalla.listado_pagina_siguiente",
      hace: { navega: "/compras/ordenes" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-la-lista",
      texto: "compras.orden.ordenes_de_compra",
      hace: { navega: "/compras/ordenes" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: {
    LISTA_CON_ORDENES: "compras.orden.ordenes_de_compra",
    VACIA: "catalogo.lista.sin_resultados",
    BORRADOR: "compras.orden.borrador",
    PEDIDA: "compras.compra.pedida",
    CERRADA: "compras.orden.cerrada",
    ANULADA: "compras.orden.anulada",
    SIN_RECIBIR: "compras.orden.sin_recibir",
    RECIBIDA_PARCIAL: "compras.compra.recibida_parcial",
    RECIBIDA: "compras.factura.recibida",
    SIN_PERMISO: "compras.error.sin_permiso",
    ERROR: "compras.error.sin_permiso",
  },
  textos: {
    "compras.orden.ordenes_de_compra": {
      usos: ["título de la lista, entrada del menú Compras y «volver» del detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.nueva_orden": {
      usos: ["enlace de la lista hacia el formulario y título de la pantalla"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.orden": {
      usos: ["palabra antes del número en la fila y en el título del detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.borrador": {
      usos: ["estado del borrador, en la fila y en el detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.pedida": {
      usos: ["estado de la orden pedida"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.cerrada": {
      usos: ["estado de la orden cerrada"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.anulada": {
      usos: ["estado de la orden anulada"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.sin_recibir": {
      usos: ["cuánto llegó, calculado: nada todavía"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.recibida_parcial": {
      usos: ["cuánto llegó, calculado: una parte"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.recibida": {
      usos: ["cuánto llegó, calculado: todo lo pedido"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.proveedor": {
      usos: ["rótulo del proveedor, en el formulario y en el detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.sucursal_de_destino": {
      usos: ["selector del formulario y rótulo del detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.entrega_prevista": {
      usos: ["campo del formulario, rótulo del detalle y fecha en la lista"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.pedido": {
      usos: ["cantidad pedida de cada línea del detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.recibido": {
      usos: ["cantidad recibida de cada línea del detalle de una orden pedida o cerrada"],
      fuente: DE_LA_MAQUETA,
    },
    "fiscal.pantalla.emitir_precio": {
      usos: ["campo del precio de cada línea, opcional"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.precio.sin_precio": {
      usos: ["precio de una línea sin precio (nunca cero)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.cantidad": {
      usos: ["campo de la cantidad de cada línea"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.pedir": {
      usos: ["botón del detalle de un borrador, solo gerente y administrador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.anular": {
      usos: ["botón de anular y botón de la hoja de anular"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.motivo": {
      usos: ["motivo de la hoja de anular"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.cancelar": {
      usos: ["cierra la hoja de anular"],
      fuente: DE_LA_MAQUETA,
    },
    "vidriera.producto.cerrar": {
      usos: ["cierra la hoja de anular (nombre accesible)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.recepcion.recibir": {
      usos: ["botón del detalle de una orden pedida que abre «Recibir» con la orden cargada"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.guardar": {
      usos: ["botón que guarda el borrador"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.seccion.agregar_producto": {
      usos: ["buscador de productos para agregar una línea"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.quitar": {
      usos: ["botón de cada línea del formulario"],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.dato.sin_elegir": {
      usos: ["opción vacía de la sucursal de destino (la orden sin destino)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.busqueda.escribi_para_ver_mas": {
      usos: ["debajo de un buscador que quedó con más de 50"],
      fuente: DE_LOS_BUSCADORES,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["lista vacía y buscadores sin resultados"],
      fuente: DE_LA_MAQUETA,
    },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["enlace al pie de la lista, solo si hay otra página"],
      fuente: DE_LA_MAQUETA,
    },
    "conexion.enviando": {
      usos: ["botón del formulario mientras envía"],
      fuente: DE_LA_MAQUETA,
    },
    "estado.reintentar": {
      usos: ["reintento del guardado tras un corte (misma clave, mismo pedido)"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.error.sin_permiso": {
      usos: ["cualquier error de las pantallas (el genérico, interfaz sobria)"],
      fuente: DE_LA_MAQUETA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeOrdenes;

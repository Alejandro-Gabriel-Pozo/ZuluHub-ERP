import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS «DEVOLUCIONES AL PROVEEDOR» (DDD:174: toda pantalla nueva nace con ficha; Compras N4). Tres rutas: la lista de devoluciones de la sucursal (`/compras/devoluciones`), «Devolver al
 * proveedor» (`/compras/devoluciones/nueva`) y el detalle de una devolución con «Anular devolución» (`/compras/devoluciones/[id]`). La comprueba `test/web/ficha-de-devoluciones.test.ts` contra el catálogo de
 * textos, el de permisos y la tabla del menú. No crea acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA CAPTURA (`compras-devolver-al-proveedor.png`) Y LA FICHA DE CONCEPTO (`conceptos/devolucion-al-proveedor.md`), cada una con su fundamento (lo decide el dueño, DDD:294):
 *  1. **Por producto y depósito, no por lote.** La devolución que ya está construida (migración 0084, `devolverAlProveedor`) es de un producto desde un depósito de la sucursal (normal, cuarentena o rechazo: decisión del dueño del 01/12/2026, DEC-COM-021); la salida de stock elige los
 *     lotes sola. La captura dice «Lote — · 24 unidades» con un solo producto: acá la hoja lista los productos que hay en el depósito elegido («24 unidades») y la cantidad se escribe por producto. SUPUESTO (DEC-COM-020) a confirmar.
 *  2. **El tope es el del control de existencia negativa de la empresa**, no un tope duro por lote: la pantalla muestra lo que hay y manda lo que se escribe; el servidor decide.
 *  3. **No crea una nota de crédito «A solicitar»** (decisión del dueño del 15/11/2026: devolver mercadería no devuelve dinero ni crea una nota; el código de dominio y la migración 0084 lo dicen). La ficha de concepto
 *     y la decisión CYN 119 decían lo contrario: el conflicto de documentos queda para el dueño.
 *  4. **Una sola lista de razones**: la lista del sistema de motivos de rechazo (decisión del dueño del 16/11/2026), sin texto libre. Cierra las preguntas 1 y 2 de la ficha de concepto.
 *  5. **Quién devuelve**: gerente y administrador; verlas, los tres roles (DEC-0712, «sin preferencia» del dueño, a confirmar). Sin permiso el botón no se ofrece y la pantalla de destino nace cerrada.
 *  6. **Proveedor y depósito son campos**: el caso de uso exige el proveedor y el depósito de donde sale; la captura no los muestra. La sucursal no es un campo: la pone el servidor.
 *  7. El remito de devolución es opcional (número y fecha, juntos): reutiliza los textos y el estilo de «Recibir» («Remito del proveedor», «Número», «Fecha del remito»); el servidor valida cada parte.
 *  8. Sin confirmación de existencia negativa: con el control en «Avisar» el servidor rechaza con el genérico (interfaz sobria: no se agrega un aviso por iniciativa propia).
 *  9. **Sin recepción separada** (compras de un paso o con factura): la compra de origen es obligatoria en cada línea y solo se ofrecen los productos que vienen de alguna compra del proveedor (DEC-COM-211). Sin textos nuevos.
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

export type FichaDeDevoluciones = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige la lectura de cada ruta. */
  accesos: Readonly<Record<string, ClaveAccion>>;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<
    Record<
      "LISTA_CON_DEVOLUCIONES" | "VACIA" | "CONFIRMADA" | "ANULADA" | "SIN_PERMISO" | "ERROR",
      ClaveDeTexto | null
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_CAPTURA: FuenteDeTexto = {
  decidio:
    "el dueño: textos de la captura y de `control.html` (aprobados el 09/11/2026) y, para los nuevos, aceptación del orquestador por delegación de textos (DDD:173), DEC-COM-020",
  donde:
    "Pedernal-docs 10-ux-ui, captura compras-devolver-al-proveedor.png y control.html («Textos nuevos»); 11-especificaciones/conceptos/devolucion-al-proveedor.md; decisiones-del-dueno-2026-11.md filas 173 y 174",
};
const DE_LA_ELECCION_DE_COMPRA: FuenteDeTexto = {
  decidio:
    "el dueño, respuesta escrita del 17/12/2026, «Decisiones para confirmar», punto D1: «sí, opción A» (elegir de qué compra viene, con lo recibido como tope); textos ya aprobados reutilizados, sin texto nuevo (DEC-COM-191)",
  donde:
    "DEC-COM-191 (registro de decisiones); textos «Compra» y «Recibido» ya aprobados (catalogo-compras.ts); Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174 (delegación de textos y pantallas)",
};
const USO = "apps/web/ui/plantillas/compras/devoluciones/";

const DE_LA_NOTA_PENDIENTE: FuenteDeTexto = {
  decidio:
    "el dueño, 22/12/2026, hoja 5, pregunta 10 (texto «Nota de crédito pendiente»); «Devoluciones que cubre» aceptado por delegación de textos (DEC-COM-222)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-222",
};

export const FICHA_DE_DEVOLUCIONES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/devoluciones/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/devoluciones/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/devoluciones/[id]/page.tsx",
    "apps/web/app/s/app/acciones-de-devoluciones-al-proveedor.ts",
    "apps/web/servidor/devoluciones-al-proveedor.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    "apps/web/ui/plantillas/compras/devoluciones/AnularDevolucion.cliente.tsx",
    "apps/web/ui/plantillas/compras/devoluciones/PantallaDeDetalleDeDevolucion.tsx",
    "apps/web/ui/plantillas/compras/devoluciones/PantallaDeDevolver.cliente.tsx",
    "apps/web/ui/plantillas/compras/devoluciones/PantallaDeListaDeDevoluciones.tsx",
    "apps/web/ui/plantillas/compras/devoluciones/modelo-de-devoluciones.ts",
    "apps/web/ui/plantillas/compras/devoluciones/resultado-de-devolucion.ts",
    "apps/web/ui/plantillas/compras/devoluciones/textos-de-devoluciones.ts",
    "src/composicion/devoluciones-al-proveedor-web.ts",
    "src/composicion/entradas-de-devoluciones-al-proveedor.ts",
  ],
  rutas: ["/compras/devoluciones", "/compras/devoluciones/nueva", "/compras/devoluciones/[id]"],
  accesos: {
    "/compras/devoluciones": "devoluciones_a_proveedor.ver",
    "/compras/devoluciones/nueva": "devoluciones_a_proveedor.registrar",
    "/compras/devoluciones/[id]": "devoluciones_a_proveedor.ver",
  },
  botones: [
    {
      id: "devolver-al-proveedor",
      texto: "compras.control.devolver_al_proveedor",
      hace: { navega: "/compras/devoluciones/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-devolucion",
      texto: "compras.control.devolver_al_proveedor",
      hace: { envia: "devoluciones_a_proveedor.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-devolucion",
      texto: "compras.devolucion_proveedor.anular_devolucion",
      hace: { envia: "devoluciones_a_proveedor.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-devolucion-confirmar",
      texto: "ventas.ticket.anular",
      hace: { envia: "devoluciones_a_proveedor.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/compras/devoluciones/[id]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pagina-siguiente",
      texto: "fiscal.pantalla.listado_pagina_siguiente",
      hace: { navega: "/compras/devoluciones" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-la-lista",
      texto: "compras.devolucion_proveedor.titulo_lista",
      hace: { navega: "/compras/devoluciones" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: {
    LISTA_CON_DEVOLUCIONES: "compras.devolucion_proveedor.devolucion",
    VACIA: "catalogo.lista.sin_resultados",
    // Una devolución confirmada no lleva insignia: es el estado normal (interfaz sobria, sin texto nuevo).
    CONFIRMADA: null,
    ANULADA: "compras.orden.anulada",
    SIN_PERMISO: "compras.error.sin_permiso",
    ERROR: "compras.error.sin_permiso",
  },
  textos: {
    "compras.devolucion_proveedor.titulo_lista": {
      usos: [
        `${USO}textos-de-devoluciones.ts`,
        "título de la lista, entrada del menú Compras y «volver» del detalle",
      ],
      fuente: DE_LA_CAPTURA,
    },
    "compras.devolucion_proveedor.devolucion": {
      usos: ["palabra antes del número en la fila y en el título del detalle"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.devolucion_proveedor.nota_pendiente": {
      usos: ["marca de la devolución que espera la nota de crédito, en la lista y el detalle"],
      fuente: DE_LA_NOTA_PENDIENTE,
    },
    "compras.devolucion_proveedor.anular_devolucion": {
      usos: ["botón y título de la hoja para anular una devolución confirmada"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.control.devolver_al_proveedor": {
      usos: ["enlace de la lista hacia la hoja, título y botón que la envía"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.control.cantidad_a_devolver": {
      usos: ["campo de la cantidad de cada producto, en blanco = no se devuelve"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.control.motivo_de_la_devolucion": {
      usos: ["selector de la razón (lista del sistema) y rótulo del motivo en el detalle"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.recepcion.remito_del_proveedor": {
      usos: ["rótulo del remito de devolución, opcional, en la hoja y en el detalle"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.recepcion.numero": { usos: ["campo del número del remito"], fuente: DE_LA_CAPTURA },
    "compras.recepcion.fecha_del_remito": {
      usos: ["campo de la fecha del remito"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.compra.proveedor": { usos: ["buscador del proveedor"], fuente: DE_LA_CAPTURA },
    "compras.compra.compra": {
      usos: [
        "rótulo del selector de la compra de la que viene un producto (opcional) y primera palabra de cada opción",
      ],
      fuente: DE_LA_ELECCION_DE_COMPRA,
    },
    "compras.conciliacion.recibido": {
      usos: ["en cada opción del selector de compra: lo recibido de esa línea, que es el tope"],
      fuente: DE_LA_ELECCION_DE_COMPRA,
    },
    "compras.compra.deposito": {
      usos: ["selector del depósito de donde sale la mercadería, solo si hay más de uno"],
      fuente: DE_LA_CAPTURA,
    },
    "ventas.ticket.anular": { usos: ["botón de la hoja de anular"], fuente: DE_LA_CAPTURA },
    "ventas.ticket.motivo": {
      usos: ["motivo de la hoja de anular y de la devolución anulada"],
      fuente: DE_LA_CAPTURA,
    },
    "catalogo.accion.cancelar": { usos: ["cierra la hoja de anular"], fuente: DE_LA_CAPTURA },
    "compras.orden.anulada": {
      usos: ["estado de la devolución anulada, en la fila y en el detalle"],
      fuente: DE_LA_CAPTURA,
    },
    "catalogo.lista.sin_resultados": {
      usos: ["lista vacía y depósito sin nada para devolver"],
      fuente: DE_LA_CAPTURA,
    },
    "catalogo.dato.sin_elegir": { usos: ["opción vacía de los selectores"], fuente: DE_LA_CAPTURA },
    "vidriera.producto.cerrar": { usos: ["cierra la hoja de anular"], fuente: DE_LA_CAPTURA },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["enlace al pie de la lista, solo si hay otra página"],
      fuente: DE_LA_CAPTURA,
    },
    "conexion.enviando": { usos: ["botón mientras envía"], fuente: DE_LA_CAPTURA },
    "estado.reintentar": {
      usos: ["reintento tras un corte (misma clave, mismo pedido)"],
      fuente: DE_LA_CAPTURA,
    },
    "compras.error.sin_permiso": {
      usos: ["cualquier error de las pantallas (el genérico, interfaz sobria)"],
      fuente: DE_LA_CAPTURA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeDevoluciones;

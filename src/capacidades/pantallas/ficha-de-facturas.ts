import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS «FACTURAS» (DDD:174: toda pantalla nueva nace con ficha; Compras 4, la factura de la empresa y su conciliación, PR B). Cuatro rutas: la lista de facturas (`/compras/facturas`), «Cargar factura»
 * (`/compras/facturas/nueva`), el detalle de una factura con sus conciliaciones y «Anular conciliación» (`/compras/facturas/[id]`) y «Conciliar» (`/compras/facturas/[id]/conciliar`). La comprueba
 * `test/web/ficha-de-facturas.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos. Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`compra-conciliar.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño, DDD:294):
 *  1. La factura es de la EMPRESA: no tiene sucursal (respuesta del dueño a la pregunta 1, 25/11/2026, DEC-0902). Lo recibido sí es por sucursal.
 *  2. El alcance de sucursales limita la propuesta, lo recibido que se muestra y las conciliaciones visibles (pregunta 6, DEC-0934). Gerente y administrador operan en todas las sucursales (H6) y son hoy quienes tienen las acciones de conciliar; un rol propio futuro (H4b) con esas acciones quedaría limitado a sus sucursales asignadas.
 *  3. «Anular conciliación» no pide motivo (la entrada de `anularConciliacion` no lo lleva) y solo se ofrece en una conciliación no anulada que repartió solo sucursales del alcance de quien anula. 4. Sin filtros en la lista (pregunta 8, DEC-0905).
 *  6. «Tomar el costo de la factura» (PR C, pregunta 2 del dueño, «b chica», DEC-0903): el botón va por línea recibida (por sucursal) debajo de lo recibido de cada línea de la factura, solo si esa línea de la factura cubre
 *     TODA la línea recibida y ella sola, y la persona puede corregir compras y ajustar stock. La hoja muestra el producto, la sucursal con lo recibido y el «Precio neto» ya cargado (no se escribe nada). Con el costo ya
 *     tomado la línea muestra «Precio neto: $ …» y no «Costo por unidad de stock» con su importe (desvío de la maqueta (DEC-0944, por aprobar): la lectura no tiene la condición de IVA de la empresa para calcularlo y una línea ya
 *     corregida tampoco lo muestra en la ficha de compras; costo de revertir: medio, hay que darle esa condición a las consultas). «Anular conciliación» se sigue ofreciendo con el costo tomado (DEC-0941: el costo es de la
 *     línea recibida, no de la conciliación).
 *  5. «Cargar factura» es el bloque de la factura de «Nueva compra» (los mismos datos y textos) con un producto por línea y sin remito, sin depósito y sin sucursal.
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

export type FichaDeFacturas = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige la lectura de cada ruta. */
  accesos: Readonly<Record<string, ClaveAccion>>;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado. */
  estados: Readonly<
    Record<
      | "FALTA_RECIBIR"
      | "FALTA_CONCILIAR"
      | "CONCILIADA_EN_PARTE"
      | "CONCILIADA"
      | "ANULADA"
      | "VACIA"
      | "SIN_PERMISO"
      | "ERROR",
      ClaveDeTexto
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño: textos del prototipo aprobado de compras (09/11/2026, compra.html), «Falta conciliar» y «Conciliada en parte» aprobados el 25/11/2026 y, para los nuevos, aceptación del orquestador por delegación de textos (DDD:173) con el chat del dueño del 25/11/2026 (DEC-0935)",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas compra.html y compra-conciliar.html; 11-especificaciones/plan-de-pantallas-compras-4-2026-11-25.md §4 y §5; decisiones-del-dueno-2026-11.md filas 173 y 174",
};
const USO = "apps/web/ui/plantillas/compras/facturas/";

const DEL_HISTORIAL: FuenteDeTexto = {
  decidio:
    "el dueño pidió el historial arriba de la factura (17/12/2026); el orquestador aceptó el inventario, solo con palabras ya aprobadas (DEC-COM-201, filas 173 y 174 del 15/11/2026)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-200 y DEC-COM-201",
};

const DE_LOS_BUSCADORES: FuenteDeTexto = {
  decidio: "el dueño, hoja 4 del 22/12/2026, «3. A» y «4. A» (DEC-COM-217)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-217.json (hoja 4 del dueño; todavía no está en Pedernal-docs)",
};
const DEL_PEDIDO: FuenteDeTexto = {
  decidio:
    "el dueño delegó textos y pantallas en el orquestador (filas 173 y 174); solo con palabras ya aprobadas: anular desde el historial el pedido de pago cuyo correo no salió (DEC-COM-214)",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-214",
};

const DE_ANULAR_LA_FACTURA: FuenteDeTexto = {
  decidio:
    "el dueño delegó textos y pantallas en el orquestador (filas 173 y 174); solo con palabras ya aprobadas: anular desde el detalle una factura cargada sola (aprobado por el orquestador el 23/12/2026); y el dueño, ese día (respuesta «13 A»): cada botón de anular dice qué anula",
  donde: "Pedernal-docs decisiones-del-dueno-2026-11.md filas 173 y 174",
};

const DE_LA_DIFERENCIA: FuenteDeTexto = {
  decidio:
    "el dueño, 07/12/2026 (DEC-COM-175): la etiqueta «Motivo de la diferencia», obligatoria solo si la diferencia supera $ 1 por alícuota; maqueta `compras-motivo-de-la-diferencia.html` aprobada el 07/12/2026",
  donde:
    "Pedernal-docs, brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras y maqueta `compras-motivo-de-la-diferencia.html` (10-ux-ui) (commit c430ba2); DEC-COM-175",
};

const DE_SIN_DATOS_FISCALES: FuenteDeTexto = {
  decidio:
    "el dueño, 29/12/2026 (DEC-COM-272): lo cargado sin datos fiscales confirmados va marcado «Datos fiscales sin confirmar», queda en pendientes y se confirma después; el botón y la lista vacía van a su hoja",
  donde:
    "Pedernal-docs, acta del dueño A-116 punto 50 (29/12/2026); arquitectura/decisiones/registro/DEC-COM-272.json",
};

export const FICHA_DE_FACTURAS = {
  archivos: [
    "apps/web/ui/plantillas/compras/CampoDelMotivoDeLaDiferencia.cliente.tsx",
    "apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia.ts",
    "apps/web/app/s/app/(operacion)/compras/facturas/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/facturas/nueva/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/facturas/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/facturas/[id]/conciliar/page.tsx",
    "apps/web/app/s/app/acciones-de-facturas.ts",
    "apps/web/servidor/facturas.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    "apps/web/ui/plantillas/compras/facturas/AccionesDeLaConciliacion.cliente.tsx",
    "apps/web/ui/plantillas/compras/facturas/PantallaDeCargarFactura.cliente.tsx",
    "apps/web/ui/plantillas/compras/facturas/PantallaDeConciliar.cliente.tsx",
    "apps/web/ui/plantillas/compras/facturas/PantallaDeDetalleDeFactura.tsx",
    "apps/web/ui/plantillas/compras/facturas/PantallaDeListaDeFacturas.tsx",
    "apps/web/ui/plantillas/compras/facturas/TomarElCosto.cliente.tsx",
    "apps/web/ui/plantillas/compras/facturas/apoyo-de-facturas.ts",
    "apps/web/ui/plantillas/compras/facturas/modelo-de-cargar-factura.ts",
    "apps/web/ui/plantillas/compras/facturas/modelo-de-conciliar.ts",
    "apps/web/ui/plantillas/compras/facturas/modelo-de-facturas.ts",
    "apps/web/ui/plantillas/compras/facturas/resultado-de-factura.ts",
    "apps/web/ui/plantillas/compras/facturas/textos-de-facturas.ts",
    "src/composicion/entradas-de-facturas.ts",
    "src/composicion/facturas-web.ts",
    "src/composicion/rastro-de-factura-web.ts",
    "apps/web/servidor/anular-pedido-de-pago.ts",
    "apps/web/app/s/app/acciones-de-anular-pedido-de-pago.ts",
    "apps/web/ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente.tsx",
    "src/composicion/anular-pedido-de-pago-web.ts",
    "apps/web/ui/plantillas/compras/facturas/HojaDeAnularFactura.cliente.tsx",
    "src/composicion/anular-factura-web.ts",
    "apps/web/ui/plantillas/compras/facturas/HistorialDeLaFactura.tsx",
    "apps/web/ui/plantillas/compras/facturas/modelo-del-historial.ts",
    "apps/web/ui/plantillas/compras/facturas/textos-del-historial.ts",
    "apps/web/app/s/app/(operacion)/compras/facturas/sin-confirmar/page.tsx",
    "apps/web/app/s/app/acciones-de-datos-fiscales.ts",
    "apps/web/servidor/datos-fiscales.ts",
    "src/composicion/datos-fiscales-web.ts",
    "apps/web/ui/plantillas/compras/sin-confirmar/PantallaDeSinConfirmar.tsx",
    "apps/web/ui/plantillas/compras/sin-confirmar/ConfirmarDatosFiscales.cliente.tsx",
    "apps/web/ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar.ts",
  ],
  rutas: [
    "/compras/facturas",
    "/compras/facturas/nueva",
    "/compras/facturas/[id]",
    "/compras/facturas/[id]/conciliar",
    "/compras/facturas/sin-confirmar",
  ],
  accesos: {
    "/compras/facturas": "comprobantes_de_proveedor.ver",
    "/compras/facturas/nueva": "comprobantes_de_proveedor.registrar",
    "/compras/facturas/[id]": "comprobantes_de_proveedor.ver",
    "/compras/facturas/[id]/conciliar": "conciliaciones.conciliar",
    "/compras/facturas/sin-confirmar": "compras.corregir",
  },
  botones: [
    {
      id: "ver-sin-datos-fiscales",
      texto: "compras.sin_datos_fiscales.titulo",
      hace: { navega: "/compras/facturas/sin-confirmar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "confirmar-datos-fiscales",
      texto: "compras.sin_datos_fiscales.boton",
      hace: { envia: "compras.corregir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cargar-factura",
      texto: "compras.factura.cargar_factura",
      hace: { navega: "/compras/facturas/nueva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enviar-factura",
      texto: "compras.factura.cargar_factura",
      hace: { envia: "comprobantes_de_proveedor.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "conciliar",
      texto: "compras.conciliacion.conciliar",
      hace: { navega: "/compras/facturas/[id]/conciliar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "confirmar-conciliacion",
      texto: "compras.conciliacion.validar_conciliacion",
      hace: { envia: "conciliaciones.conciliar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-conciliacion",
      texto: "compras.conciliacion.anular",
      hace: { envia: "conciliaciones.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-conciliacion-confirmar",
      texto: "ventas.ticket.anular",
      hace: { envia: "conciliaciones.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-factura",
      texto: "roles.accion.comprobantes_de_proveedor.anular",
      hace: { envia: "comprobantes_de_proveedor.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-pedido",
      texto: "roles.accion.pedidos_de_pago.anular",
      hace: { envia: "pedidos_de_pago.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "tomar-el-costo",
      texto: "compras.factura.tomar_costo",
      hace: { envia: "compras.corregir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "tomar-el-costo-confirmar",
      texto: "compras.factura.tomar_costo",
      hace: { envia: "compras.corregir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cancelar",
      texto: "catalogo.accion.cancelar",
      hace: { navega: "/compras/facturas/[id]" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pagina-siguiente",
      texto: "fiscal.pantalla.listado_pagina_siguiente",
      hace: { navega: "/compras/facturas" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-la-lista",
      texto: "compras.factura.titulo_lista",
      hace: { navega: "/compras/facturas" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: {
    FALTA_RECIBIR: "compras.compra.facturada_falta_recibir",
    FALTA_CONCILIAR: "compras.conciliacion.estado_falta_conciliar",
    CONCILIADA_EN_PARTE: "compras.conciliacion.estado_conciliada_en_parte",
    CONCILIADA: "compras.conciliacion.todo_coincide",
    ANULADA: "compras.orden.anulada",
    VACIA: "catalogo.lista.sin_resultados",
    SIN_PERMISO: "compras.error.sin_permiso",
    ERROR: "compras.error.sin_permiso",
  },
  textos: {
    "compras.sin_datos_fiscales.titulo": {
      usos: ["apps/web/ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar.ts"],
      fuente: DE_SIN_DATOS_FISCALES,
    },
    "compras.sin_datos_fiscales.boton": {
      usos: ["apps/web/ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar.ts"],
      fuente: DE_SIN_DATOS_FISCALES,
    },
    "compras.sin_datos_fiscales.vacio": {
      usos: ["apps/web/ui/plantillas/compras/sin-confirmar/textos-de-sin-confirmar.ts"],
      fuente: DE_SIN_DATOS_FISCALES,
    },
    "compras.factura.cargada_por": {
      usos: [`${USO}textos-del-historial.ts`, "fila de quién cargó la factura, en el historial"],
      fuente: DEL_HISTORIAL,
    },
    "compras.orden.pedido": {
      usos: [
        `${USO}textos-del-historial.ts`,
        "fila del pedido de pago, en el historial de la factura",
      ],
      fuente: DEL_HISTORIAL,
    },
    "compras.reemplazo.pago": {
      usos: [`${USO}textos-del-historial.ts`, "fila del pago, en el historial de la factura"],
      fuente: DEL_HISTORIAL,
    },
    "stock.motivo.correccion": {
      usos: [
        `${USO}textos-del-historial.ts`,
        "fila de una corrección, en el historial de la factura",
      ],
      fuente: DEL_HISTORIAL,
    },
    "caja.estado.anulado": {
      usos: [
        `${USO}textos-del-historial.ts`,
        "«Anulado» junto al pedido, el pago o la conciliación anulados, en el historial; y el de anular la factura",
      ],
      fuente: DEL_HISTORIAL,
    },
    "cierre.cerrada_por": {
      usos: [
        `${USO}textos-del-historial.ts`,
        "línea «persona · fecha y hora» de cada hecho del historial",
      ],
      fuente: DEL_HISTORIAL,
    },
    "compras.factura.motivo_de_la_diferencia": {
      usos: [
        "el campo del motivo, debajo del total que dice el papel de «Cargar factura», solo cuando el servidor dice que la diferencia pasa de $ 1 por alícuota o rechazó al guardar",
      ],
      fuente: DE_LA_DIFERENCIA,
    },
    "compras.factura.titulo_lista": {
      usos: [
        `${USO}textos-de-facturas.ts`,
        "título de la lista, entrada del menú Compras y «volver» del detalle",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.cargar_factura": {
      usos: ["enlace de la lista hacia «Cargar factura», título y botón del formulario"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.total_segun_la_factura": {
      usos: ["total que dice la factura, en el detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.compra.proveedor": {
      usos: ["buscador del proveedor del formulario"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.recepcion.recepcion": {
      usos: ["palabra antes del número de la recepción en cada línea a conciliar"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.conciliar": {
      usos: ["botón del detalle hacia la pantalla de repartir y título de esa pantalla"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.validar_conciliacion": {
      usos: ["botón que guarda el reparto, solo gerente y administrador"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.facturado": {
      usos: ["rótulo de lo facturado de cada línea, en el detalle y al conciliar"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.recibido": {
      usos: ["rótulo de lo recibido por sucursal, en el detalle y al conciliar"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.conciliado": {
      usos: ["rótulo de lo ya conciliado de cada línea, en el detalle"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.a_conciliar": {
      usos: ["rótulo del campo de cantidad por línea recibida al conciliar"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.conciliaciones": {
      usos: ["título del bloque con las conciliaciones hechas, solo con permiso para verlas"],
      fuente: DE_LA_MAQUETA,
    },
    "roles.accion.comprobantes_de_proveedor.anular": {
      usos: ["botón de anular la factura y título de su hoja"],
      fuente: DE_ANULAR_LA_FACTURA,
    },
    "roles.accion.pedidos_de_pago.anular": {
      usos: [
        "botón de anular un pedido de pago cuyo correo no salió, en el historial de la factura",
      ],
      fuente: DE_ANULAR_LA_FACTURA,
    },
    "compras.factura.costo_no_cambia_al_anular": {
      usos: ["aviso al anular la factura"],
      fuente: DE_ANULAR_LA_FACTURA,
    },
    "compras.conciliacion.anular": {
      usos: ["botón de cada conciliación y título de su hoja, solo gerente y administrador"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.tomar_costo": {
      usos: [
        "botón de cada línea recibida cubierta entera por esta línea de la factura, y título y botón de su hoja; solo gerente y administrador",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "compras.factura.precio_neto": {
      usos: ["precio de la factura que muestra la hoja de tomar el costo y el que quedó tomado"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.anular": {
      usos: [
        "botón de confirmar en las hojas de anular una conciliación, la factura y un pedido de pago",
      ],
      fuente: DE_LA_MAQUETA,
    },
    "catalogo.accion.cancelar": { usos: ["cierra la hoja de anular"], fuente: DE_LA_MAQUETA },
    "ventas.ticket.motivo": {
      usos: ["motivo de anular un pedido de pago", "motivo de anular la factura"],
      fuente: DEL_PEDIDO,
    },
    "vidriera.producto.cerrar": { usos: ["cierra la hoja"], fuente: DEL_PEDIDO },
    "compras.compra.facturada_falta_recibir": {
      usos: ["estado de la factura sin nada recibido de sus productos"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.estado_falta_conciliar": {
      usos: ["estado de la factura con mercadería recibida sin repartir"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.estado_conciliada_en_parte": {
      usos: ["estado de la factura conciliada en parte"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.conciliacion.todo_coincide": {
      usos: ["estado de la factura conciliada por completo"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.orden.anulada": {
      usos: ["estado de la factura anulada y marca de una conciliación anulada"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.busqueda.escribi_para_ver_mas": {
      usos: ["debajo de un buscador que quedó con más de 50"],
      fuente: DE_LOS_BUSCADORES,
    },
    "catalogo.lista.sin_resultados": { usos: ["lista vacía"], fuente: DE_LA_MAQUETA },
    "fiscal.pantalla.listado_pagina_siguiente": {
      usos: ["enlace al pie de la lista, solo si hay otra página"],
      fuente: DE_LA_MAQUETA,
    },
    "compras.error.sin_permiso": {
      usos: ["cualquier error de las pantallas (el genérico, interfaz sobria)"],
      fuente: DE_LA_MAQUETA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeFacturas;

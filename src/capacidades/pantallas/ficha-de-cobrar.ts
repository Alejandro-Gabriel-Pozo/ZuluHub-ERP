import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «COBRAR» DEL MOSTRADOR (DDD:174: toda pantalla nueva nace con ficha). Es la vista de cobro dentro de la venta rápida (`/ventas/venta-rapida`): la barra de la venta (aviso de caja y «Cobrar»),
 * la vista «Cobro», la vista «Resultado» y el cuadro de «Anular». Declara los archivos, los botones con la acción de permiso que cada uno envía, los estados y cada texto con SU uso y SU fuente. Es solo una declaración:
 * la comprueba `test/web/ficha-de-cobrar.test.ts` contra el catálogo de textos y el de permisos. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`venta-rapida-v4.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño):
 *  1. «Abrir caja»: la maqueta lo lleva a una pantalla «Abrir caja» con «Fondo inicial» dentro de la venta; acá es un enlace a la pantalla de Caja (`/caja`), solo para quien puede abrirla (`sesiones_caja.abrir`; DEC-0502).
 *     Fundamento: la pantalla de Caja ya existe y es el único lugar que abre sesiones. Costo de cambiarlo: un PR aparte (PR-3c). SUPUESTO (DEC-0770), lo decide el dueño.
 *  2. «El precio cambió»: la maqueta lo avisa en la cuenta; el servidor no distingue ese rechazo y todo rechazo de negocio sale como «No se pudo cobrar. No se cobró nada.». Necesita un código público nuevo.
 *  3. «Sin elegir» en la cuenta de cobro, sin «= $ …» bajo el importe, «Enviando…» en el botón y sin edición con un envío sin respuesta: conservados (DDD:298, aceptados por el dueño el 18/11).
 *  4. Datos del cobro (cupón, últimos 4, marca, cuotas, DNI): todos «(opcional)»; el sistema registra y no bloquea por un dato que falta (criterio permisivo del dueño, 18/11/2026).
 *  5. Ticket del cliente (PR-5, `vTicket`): el papel va con letra de ancho fijo (lo arma el servidor en columnas), el botón «Imprimir ticket» queda ocupado hasta que el servidor responde, y medida y opciones van en renglones sangrados.
 *     Fundamento: lo que se ve en pantalla es lo que se imprime (una sola forma de armar el papel). Aceptado por el dueño el 18/11/2026 (I3, I7 y T4).
 *  6. Con el día cerrado las tarjetas de producto se apagan (maqueta `bloqueaAgregar`): es la integridad de la jornada, no un control de la empresa. Con el día en cierre la cuenta se arma y «Cobrar» queda apagado (DEC-VEN-190).
 *  7. Toque único y disposición para computadora (DEC-VEN-111, dueño 15/12/2026): un producto simple (sin medida ni opciones, por unidad, con precio de lista) se suma con un toque, sin la hoja de la
 *     maqueta; la cantidad de una línea por unidad se corrige con «−» y «+» («Restar uno», «Sumar uno»). En una pantalla ancha la cuenta va fija a la derecha (sin «Ver cuenta») y la grilla usa tantas
 *     columnas como entren; en el celular la barra va en un solo renglón. El grupo «Promociones» (E8-T10, PR-E2b) usa la misma sección y la misma hoja que el salón, con sus textos ya aprobados (`catalogo.promocion.menu` y `catalogo.promocion.elige_uno`): una promoción se agrega de a una, sin cantidad, y en la cuenta lleva el nombre del combo, los platos elegidos debajo y «Quitar».
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    | Readonly<{ navega: string }>
    | Readonly<{ envia: ClaveAccion }>
    | "abre-la-vista"
    | "abre-el-ticket"
    | "imprime-con-el-navegador"
    | "vuelve"
    | "abre-el-cuadro"
    | "agrega-una-fila";
  /** Qué se ve sin el permiso o sin caja: el botón apagado es solo una ayuda; decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeCobrar = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  /** Todo rechazo de negocio del cobro sale como «No se pudo cobrar. No se cobró nada.»; el resto, con el genérico. */
  estados: Readonly<Record<"RECHAZO_DEL_COBRO" | "SIN_CAJA" | "SIN_PERMISO", string>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DE_LA_MAQUETA: FuenteDeTexto = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la versión anterior de la venta rápida), 15/11/2026 (aceptó los textos propuestos, fila 171) y 18/11/2026 (regla «manda la maqueta», fila 294); decisiones-del-dueno-2026-11.md",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta venta-rapida-v4.html (vCobro, vResultado, vDlg, franjaCaja); DEC-0500 y DEC-0769",
};
const DE_LA_VENTA_EN_COMPUTADORA: FuenteDeTexto = {
  decidio:
    "el dueño, 15/12/2026 («Sí, producto simple con un solo toque»), con la ficha de la disposición aceptada por delegación (fila 174)",
  donde:
    "Pedernal-docs, decisiones-del-dueno-2026-12.md (15/12/2026); maqueta claude.ai/artifact/GZ3mUapuuuQb5WCXLgKbar; DEC-VEN-111",
};
const DE_CAJA_SIN_CAJA: FuenteDeTexto = {
  decidio:
    "el dueño, 05/12/2026 (aprobó «Todavía no hay una caja en esta sucursal.»; DEC-CAJ-105); aquí se reusa para el mismo hecho en la barra de la venta (hallazgo H6 del informe de Usuario 0)",
  donde:
    "Pedernal-docs, brief PR-CAJ-2 §6 (Diseño, 05/12/2026); arquitectura/decisiones/registro/DEC-CAJ-105.json",
};
const DE_ANULAR_COBRADO: FuenteDeTexto = {
  decidio:
    "el dueño, 05/12/2026: aprobó la maqueta anular-ticket-cobrado.html y los cuatro textos nuevos (decisiones-del-dueno-2026-12.md, punto C); asentado en DEC-VEN-100",
  donde:
    "arquitectura/decisiones/registro/DEC-VEN-100.json; Pedernal-docs 10-ux-ui, maqueta anular-ticket-cobrado.html",
};
/** El aviso de vender sin existencias (DEC-STK-011): el texto del aviso es el ya aprobado de stock; «Confirmar» y «Cancelar» reusan los de la venta a $ 0. */
const DE_LA_EXISTENCIA_NEGATIVA: FuenteDeTexto = {
  decidio:
    "el dueño, 05/12/2026 (respuesta 4 al hallazgo C-03 de Usuario 0: «Avisar por defecto y corregir el texto»)",
  donde:
    "Pedernal-docs, informe-2 de Usuario 0 (hallazgo C-03); DEC-STK-011; el texto «Va a quedar en negativo. ¿Confirmás?» ya estaba aprobado en E5 (D125, stock.error.control_avisa)",
};
const DE_LA_COBERTURA: FuenteDeTexto = {
  decidio:
    "el dueño, 17/12/2026 (respuesta a la decisión B2: «Sí a las dos», avisos de un insumo sin artículo ni receta); la redacción la aceptó Padre el 17/12/2026 (delegación, fila 173); DEC-STK-026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-12.md (respuesta del dueño del 17/12/2026, relevada por Padre); DEC-STK-026",
};
const USO = "apps/web/ui/plantillas/cobrar/";

export const FICHA_DE_COBRAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas/venta-rapida/page.tsx",
    "apps/web/app/s/app/acciones-de-cobrar.ts",
    "apps/web/servidor/cobrar.ts",
    "apps/web/ui/plantillas/venta/PantallaDeVentaRapida.cliente.tsx",
    "apps/web/ui/plantillas/venta/CuentaDeLaVenta.cliente.tsx",
    "apps/web/ui/plantillas/venta/SeccionesDeLaVenta.cliente.tsx",
    "apps/web/ui/plantillas/venta/PromocionesDelMostrador.cliente.tsx",
    "apps/web/ui/plantillas/venta/useHojaDelProducto.cliente.tsx",
    "apps/web/ui/plantillas/venta/HojaDePromocion.cliente.tsx",
    "apps/web/ui/plantillas/venta/SeccionDePromociones.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/PantallaDeCobro.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/RechazoDelCobro.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/confirmaciones-de-la-venta.ts",
    "apps/web/ui/plantillas/cobrar/FilaDeCobro.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/DatosDelMedio.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/ResultadoDelCobro.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/AnularElTicket.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/TicketDelCliente.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/PapelDelTicket.cliente.tsx",
    "apps/web/ui/plantillas/facturacion/impresion/PapelDelCliente.module.css",
    "apps/web/ui/plantillas/facturacion/impresion/useAltoDelTicket.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/modelo-de-cobro.ts",
    "apps/web/ui/plantillas/cobrar/modelo-de-anular.ts",
    "apps/web/ui/plantillas/cobrar/textos-de-cobrar.ts",
  ],
  rutas: ["/ventas/venta-rapida"],
  botones: [
    {
      id: "cobrar-de-la-barra",
      texto: "ventas.cobro.cobrar",
      hace: "abre-la-vista",
      sinPermiso: "APAGADO",
    },
    {
      id: "abrir-caja",
      texto: "caja.sesion.abrir",
      hace: { navega: "/caja" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "volver-a-la-cuenta",
      texto: "ventas.cobro.volver_a_la_cuenta",
      hace: "vuelve",
      sinPermiso: "APAGADO",
    },
    {
      id: "agregar-otro-medio",
      texto: "ventas.cobro.agregar_otro_medio",
      hace: "agrega-una-fila",
      sinPermiso: "APAGADO",
    },
    {
      id: "cobrar",
      texto: "ventas.cobro.cobrar",
      hace: { envia: "tickets.cobrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "volver-al-cobro",
      texto: "ventas.cobro.volver_al_cobro",
      hace: "vuelve",
      sinPermiso: "APAGADO",
    },
    {
      id: "confirmar-el-negativo",
      texto: "ventas.venta.validar",
      hace: { envia: "tickets.cobrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cancelar-el-negativo",
      texto: "ventas.venta.cancelar",
      hace: "vuelve",
      sinPermiso: "APAGADO",
    },
    {
      id: "imprimir-ticket",
      texto: "ventas.ticket.imprimir_ticket",
      hace: "abre-el-ticket",
      sinPermiso: "APAGADO",
    },
    {
      id: "volver-del-ticket",
      texto: "ventas.ticket.volver",
      hace: "vuelve",
      sinPermiso: "APAGADO",
    },
    {
      id: "imprimir",
      texto: "ventas.ticket.imprimir",
      hace: "imprime-con-el-navegador",
      sinPermiso: "APAGADO",
    },
    { id: "anular", texto: "ventas.ticket.anular", hace: "abre-el-cuadro", sinPermiso: "APAGADO" },
    {
      id: "anular-ok",
      texto: "ventas.ticket.anular",
      hace: { envia: "tickets.corregir" },
      sinPermiso: "APAGADO",
    },
    // VFCP-9: el ticket recién cobrado se anula devolviendo el dinero en la misma operación, desde la caja con que se cobró (el servidor exige además `devoluciones.registrar`).
    {
      id: "anular-y-devolver-ok",
      texto: "ventas.ticket.anular_y_devolver",
      hace: { envia: "tickets.corregir" },
      sinPermiso: "APAGADO",
    },
    { id: "nueva-venta", texto: "ventas.venta.nueva", hace: "vuelve", sinPermiso: "APAGADO" },
  ],
  estados: {
    RECHAZO_DEL_COBRO: "ventas.cobro.no_se_pudo",
    SIN_CAJA: "ventas.cobro.abri_la_caja",
    SIN_PERMISO: "ventas.error.accion_no_permitida",
  },
  textos: {
    "ventas.cobro.cobrar": {
      usos: [`${USO}textos-de-cobrar.ts`, "botón de la barra y de la vista"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.cobro.titulo": { usos: ["título de la vista de cobro"], fuente: DE_LA_MAQUETA },
    "ventas.cobro.volver_a_la_cuenta": {
      usos: ["«‹» de la barra de la vista"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.cobro.resultado": { usos: ["título de la vista de resultado"], fuente: DE_LA_MAQUETA },
    "ventas.cobro.no_se_pudo": {
      usos: ["aviso del resultado de un rechazo"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.cobro.volver_al_cobro": {
      usos: ["botón del resultado de un rechazo"],
      fuente: DE_LA_MAQUETA,
    },
    "stock.cobertura.al_vender": {
      usos: [
        "aviso del resultado del cobro (mostrador y mesa) con los insumos de opciones que la venta llevó sin artículo ni receta: no descontaron nada; solo para gerente y administrador (stock.ver_cobertura_de_consumo; DEC-STK-027)",
      ],
      fuente: DE_LA_COBERTURA,
    },
    "stock.error.control_avisa": {
      usos: [
        "aviso de la vista de cobro cuando la venta deja existencias en negativo, con «Confirmar» y «Cancelar»",
      ],
      fuente: DE_LA_EXISTENCIA_NEGATIVA,
    },
    "ventas.venta.validar": {
      usos: ["botón «Confirmar» del aviso de existencia negativa: reenvía el cobro confirmando"],
      fuente: DE_LA_EXISTENCIA_NEGATIVA,
    },
    "ventas.venta.cancelar": {
      usos: ["botón «Cancelar» del aviso de existencia negativa: vuelve al cobro sin cobrar"],
      fuente: DE_LA_EXISTENCIA_NEGATIVA,
    },
    "ventas.cobro.abri_la_caja": { usos: ["aviso de la barra de la venta"], fuente: DE_LA_MAQUETA },
    "caja.configuracion.falta_caja": {
      usos: [`${USO}textos-de-cobrar.ts`, "aviso de la barra de la venta sin ninguna caja creada"],
      fuente: DE_CAJA_SIN_CAJA,
    },
    "ventas.cobro.agregar_otro_medio": { usos: ["botón de la vista"], fuente: DE_LA_MAQUETA },
    "ventas.ticket.imprimir_ticket": {
      usos: ["botón del resultado, solo con la venta cobrada, antes de «Anular»"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.del_cliente": {
      usos: ["título de la vista del ticket y nombre accesible del papel"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.imprimir": {
      usos: ["botón del pie de la vista del ticket (diálogo de impresión del navegador)"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.volver": { usos: ["«‹» de la vista del ticket"], fuente: DE_LA_MAQUETA },
    "ventas.ticket.anular": {
      usos: ["botón del resultado", "título y botón del cuadro"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas.ticket.anular_y_devolver": {
      usos: ["título y botón del cuadro de anular un ticket cobrado"],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.se_devuelve_en_caja": {
      usos: ["rótulo de lo que se devuelve por medio en el cuadro de anular un ticket cobrado"],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.abrir_la_caja_para_devolver": {
      usos: ["aviso del cuadro de anular un ticket cobrado sin caja; no se ofrece anular"],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.devuelto_en_parte_antes": {
      usos: [
        "lo ya devuelto por «Devolver» en el cuadro de anular (solo desde la ficha del ticket)",
      ],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.venta.nueva": { usos: ["botón del resultado"], fuente: DE_LA_MAQUETA },
    "ventas.error.accion_no_permitida": {
      usos: ["aviso de la barra y errores sueltos"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.sesion.abrir": { usos: ["enlace del aviso de la barra"], fuente: DE_LA_MAQUETA },
    "ventas.venta.restar_uno": {
      usos: [
        "apps/web/ui/plantillas/venta/CuentaDeLaVenta.cliente.tsx",
        "nombre accesible de «−» en una línea por unidad de la cuenta",
      ],
      fuente: DE_LA_VENTA_EN_COMPUTADORA,
    },
    "ventas.venta.sumar_uno": {
      usos: [
        "apps/web/ui/plantillas/venta/CuentaDeLaVenta.cliente.tsx",
        "nombre accesible de «+» en una línea por unidad de la cuenta",
      ],
      fuente: DE_LA_VENTA_EN_COMPUTADORA,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeCobrar;

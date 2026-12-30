import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LAS FICHAS DE «TICKETS DEL DÍA» Y «FICHA DEL TICKET» (DDD:174: toda pantalla nueva nace con ficha). Dos rutas: la lista de la jornada (`/ventas/tickets-del-dia`) y la ficha de un ticket
 * (`/ventas/tickets-del-dia/[ticketId]`) con «Imprimir ticket» y «Anular»; «Ticket del cliente» y la hoja de anular son los de la venta rápida (`ficha-de-cobrar.ts`). Es solo una declaración: la comprueba
 * `test/web/ficha-de-tickets-del-dia.test.ts` contra el catálogo de textos y el de permisos. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una acción de permiso que se mueve sin que la ficha lo note.
 *
 * DIFERENCIAS CON LA MAQUETA (`tickets-del-dia.html`; la maqueta manda: cada desvío lleva su fundamento y lo decide el dueño):
 *  1. La fila de la lista es un ENLACE a la ficha, no un botón: la ficha tiene su ruta y lo que navega es un enlace (teclado, lector de pantalla, abrir en otra pestaña); se ve y se toca igual. El dueño lo aceptó el 18/11/2026 (T5).
 *  2. La ruta lleva el módulo (`/ventas/tickets-del-dia`), como la venta rápida (`/ventas/venta-rapida`): es la convención de rutas de la app (DEC-0783).
 *  3. «Caja 1» de la maqueta es el nombre real de la caja, sin rótulo (no hay texto aprobado «Caja» en la ficha): SUPUESTO de DEC-0782, un texto más si el dueño lo quiere.
 *  4. Orden de los botones de la hoja de anular: «Cancelar» y después «Anular» (el dueño, 18/11/2026; rige en todas las hojas de anular).
 *  5. El correo ausente no dibuja la línea (la maqueta siempre lo tiene; sin texto nuevo).
 *  6. «Devolver» y «Anular» una devolución NO están en la maqueta `tickets-del-dia.html`: son un SUPUESTO (DEC-VEN-005) de Padre del 30/11/2026 (; la maqueta M3 `movimientos-de-dinero-de-la-jornada.html` es de otra
 *     cosa, devolver un ingreso sin ticket). Hoja «Devolver» (un importe por medio cobrado y el motivo; «Cancelar» y después «Devolver») y, en la sección «Devoluciones» de la ficha, «Anular» por cada devolución
 *     (hoja con el motivo). Solo en un ticket cobrado. La pantalla no esconde ni apaga por permiso (`devoluciones.registrar`, gerente y administrador): decide el servidor. Sin texto de rechazo propio: el genérico.
 *  7. VFCP-9, «Anular» un ticket COBRADO (maqueta `anular-ticket-cobrado.html`, aprobada por el dueño el 05/12/2026): la hoja pasa a «Anular y devolver el dinero» y muestra lo que devolvería el servidor por medio
 *     («Se devuelve en caja:», la caja y el total), lo ya devuelto antes («Devuelto en parte antes») y el motivo; del pedido solo viaja la caja. Sin una caja abierta dice «Hay que abrir la caja para devolver el
 *     dinero.» y solo ofrece «Cancelar». Sin nada por devolver o sin cobrar, es la hoja de siempre. La maqueta muestra además «Devuelto en caja» en la ficha anulada: NO es uno de los cuatro textos aprobados, así que
 *     no se escribe: la devolución se lee en la sección «Devoluciones» de la ficha (HALLAZGO para Diseño). El permiso de devolver lo decide el servidor (el botón se ofrece y el rechazo es el genérico).
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    | Readonly<{ navega: string }>
    | Readonly<{ envia: ClaveAccion }>
    | "abre-el-ticket"
    | "abre-el-cuadro"
    | "agrega-una-fila"
    | "vuelve";
  /** La pantalla no esconde ni apaga por permiso, factura ni día cerrado (Interfaz sobria): decide el servidor y su respuesta se muestra. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeTicketsDelDia = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  botones: readonly BotonDeFicha[];
  /** Todo rechazo de negocio sale como el genérico; la única excepción es anular con factura vigente. */
  estados: Readonly<
    Record<
      "VACIO" | "SIN_PERMISO" | "ANULAR_RECHAZADO" | "ANULAR_CON_FACTURA" | "ANULAR_SIN_CAJA",
      ClaveDeTexto
    >
  >;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_SALDO_USADO_EN_PARTE: FuenteDeTexto = {
  decidio:
    "el dueño, 29/12/2026: «El cliente ya pagó {importe} de esta venta. Al anularla, le quedan {disponible} a favor: el resto ya lo usó en otra venta.» (DEC-VEN-174)",
  donde: "arquitectura/decisiones/registro/DEC-VEN-174.json",
};

const DE_LA_ANULACION_PAGADA: FuenteDeTexto = {
  decidio:
    "el dueño, 26/12/2026: «El cliente ya pagó {importe} de esta venta. Al anularla, ese importe queda a su favor en la cuenta.» (DEC-CCL-038)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-038.json",
};

const DE_LA_VENTA_COMPENSADA: FuenteDeTexto = {
  decidio:
    "el dueño, 26/12/2026: a quien ya puede compensar no se le dice a quién pedírselo, sino que se le muestra el acceso (DEC-CCL-040)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-040.json",
};

const DE_LA_NOTA_DE_CREDITO: FuenteDeTexto = {
  decidio:
    "el dueño, 26/12/2026: solo con nota de crédito no se factura (DEC-CCL-037), y nombró el rótulo: «igual que ya existe «Saldado con nota de crédito»» (DEC-CCL-036)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-036.json y DEC-CCL-037.json; acta A-76",
};

const DE_LA_COMPENSACION: FuenteDeTexto = {
  decidio:
    "el dueño, 26/12/2026: dice «Saldado por compensación», no suma en la caja ni en lo cobrado y sí se factura (DEC-CCL-036)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-036.json; acta A-76",
};

const DEL_DUENO: FuenteDeTexto = {
  decidio:
    "el dueño, 18/11/2026 (aprobó la maqueta y sus ocho respuestas, fila 293), con la regla «manda la maqueta» (fila 294); decisiones-del-dueno-2026-11.md; por delegación (fila 173) el orquestador aceptó los textos nuevos",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta tickets-del-dia.html (vLista, vFicha, vDlg); DEC-0782 y DEC-0783",
};
const DE_DEVOLVER: FuenteDeTexto = {
  decidio:
    "A falta de maqueta del dueño, SUPUESTO de Padre (orquestador), 30/11/2026: la devolución de lo cobrado de un ticket se hace desde su ficha; textos nuevos por delegación (filas 173 y 174), pendiente de aceptación (DEC-VEN-005)",
  donde:
    "arquitectura/decisiones/registro/DEC-VEN-005.json; Pedernal-docs 10-ux-ui, maqueta movimientos-de-dinero-de-la-jornada.html (estado «Devolución (hoja)»: «Devolver» figura «A CONFIRMAR»)",
};
const DE_ANULAR_COBRADO: FuenteDeTexto = {
  decidio:
    "el dueño, 05/12/2026: aprobó la maqueta anular-ticket-cobrado.html y los cuatro textos nuevos (decisiones-del-dueno-2026-12.md, punto C); asentado en DEC-VEN-100",
  donde:
    "arquitectura/decisiones/registro/DEC-VEN-100.json; Pedernal-docs 10-ux-ui, maqueta anular-ticket-cobrado.html",
};
const DE_DEVOLVER_OTRO_MEDIO: FuenteDeTexto = {
  decidio:
    "textos del cobro ya aprobados por el dueño (maqueta venta-rapida-v4.html), reusados en la hoja «Devolver» según el brief PR-VFCP-10 de Diseño (dueño, 05/12/2026, A1: «Devolver» ofrece cualquier medio activo); sin textos nuevos",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta venta-rapida-v4.html (vCobro); brief PR-VFCP-10 (sesión de Diseño)",
};
const USO = "apps/web/ui/plantillas/tickets-del-dia/";

export const FICHA_DE_TICKETS_DEL_DIA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas/tickets-del-dia/page.tsx",
    "apps/web/app/s/app/(operacion)/ventas/tickets-del-dia/[ticketId]/page.tsx",
    "apps/web/app/s/app/acciones-de-cobrar.ts",
    "apps/web/app/s/app/acciones-de-devolver.ts",
    "apps/web/servidor/devolver.ts",
    "apps/web/servidor/tickets-del-dia.ts",
    "apps/web/ui/plantillas/tickets-del-dia/ListaDeTickets.tsx",
    "apps/web/ui/plantillas/tickets-del-dia/FichaDelTicket.cliente.tsx",
    "apps/web/ui/plantillas/tickets-del-dia/modelo-de-tickets-del-dia.ts",
    "apps/web/ui/plantillas/tickets-del-dia/textos-de-tickets-del-dia.ts",
    "apps/web/ui/plantillas/tickets-del-dia/HojaDeDevolver.cliente.tsx",
    "apps/web/ui/plantillas/tickets-del-dia/HojaDeAnularDevolucion.cliente.tsx",
    "apps/web/ui/plantillas/tickets-del-dia/modelo-de-devolver.ts",
    "apps/web/ui/plantillas/cobrar/AnularElTicket.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/modelo-de-anular.ts",
    "apps/web/ui/plantillas/cobrar/TicketDelCliente.cliente.tsx",
  ],
  rutas: ["/ventas/tickets-del-dia", "/ventas/tickets-del-dia/[ticketId]"],
  botones: [
    {
      id: "volver-a-la-lista",
      texto: "ventas.ticket.volver",
      hace: { navega: "/ventas/tickets-del-dia" },
      sinPermiso: "APAGADO",
    },
    {
      id: "imprimir-ticket",
      texto: "ventas.ticket.imprimir_ticket",
      hace: "abre-el-ticket",
      sinPermiso: "APAGADO",
    },
    { id: "anular", texto: "ventas.ticket.anular", hace: "abre-el-cuadro", sinPermiso: "APAGADO" },
    { id: "cancelar", texto: "ventas.venta.cancelar", hace: "vuelve", sinPermiso: "APAGADO" },
    {
      id: "anular-ok",
      texto: "ventas.ticket.anular",
      hace: { envia: "tickets.corregir" },
      sinPermiso: "APAGADO",
    },
    // Un ticket COBRADO: anula Y devuelve el dinero (el servidor exige además `devoluciones.registrar`).
    {
      id: "anular-y-devolver-ok",
      texto: "ventas.ticket.anular_y_devolver",
      hace: { envia: "tickets.corregir" },
      sinPermiso: "APAGADO",
    },
    {
      id: "devolver",
      texto: "ventas.ticket.devolver",
      hace: "abre-el-cuadro",
      sinPermiso: "APAGADO",
    },
    // VFCP-10: dentro de la hoja «Devolver», suma una línea con cualquier medio activo (con su cuenta de la sucursal) además de los del cobro.
    {
      id: "devolver-otro-medio",
      texto: "ventas.cobro.agregar_otro_medio",
      hace: "agrega-una-fila",
      sinPermiso: "APAGADO",
    },
    // C2 (DEC-VEN-112): la casilla de la hoja «Devolver» es un campo, no un botón; se ofrece a quien tiene `devoluciones.registrar_sin_nota_de_credito`.
    {
      id: "devolver-ok",
      texto: "ventas.ticket.devolver",
      hace: { envia: "devoluciones.registrar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "anular-devolucion",
      texto: "ventas.ticket.anular",
      hace: "abre-el-cuadro",
      sinPermiso: "APAGADO",
    },
    {
      id: "anular-devolucion-ok",
      texto: "ventas.ticket.anular",
      hace: { envia: "devoluciones.registrar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: {
    VACIO: "ventas.tickets.vacio",
    SIN_PERMISO: "ventas.error.accion_no_permitida",
    ANULAR_RECHAZADO: "ventas.error.accion_no_permitida",
    ANULAR_CON_FACTURA: "ventas.error.ticket_con_factura_vigente",
    ANULAR_SIN_CAJA: "ventas.ticket.abrir_la_caja_para_devolver",
  },
  textos: {
    "roles.accion.devoluciones.registrar_sin_nota_de_credito": {
      usos: ["casilla de la hoja «Devolver», solo con ese permiso"],
      fuente: DEL_DUENO,
    },
    "ventas.tickets.titulo": {
      usos: [`${USO}textos-de-tickets-del-dia.ts`, "título de la lista y de la ficha"],
      fuente: DEL_DUENO,
    },
    "ventas.tickets.menu": {
      usos: ["entrada de menú de Ventas, debajo de «Venta rápida»"],
      fuente: DEL_DUENO,
    },
    "ventas.tickets.vacio": { usos: ["lista de la jornada sin tickets"], fuente: DEL_DUENO },
    "ventas.tickets.jornada": {
      usos: ["cabecera de la lista y de la ficha (fecha de negocio)"],
      fuente: DEL_DUENO,
    },
    "ventas.ticket.estado.cortesia": { usos: ["estado en la lista y la ficha"], fuente: DEL_DUENO },
    "ventas.ticket.estado.por_cobrar": {
      usos: ["estado en la lista y la ficha"],
      fuente: DEL_DUENO,
    },
    "ventas.ticket.estado.cobrado_y_facturado": {
      usos: ["estado de un ticket con comprobante vigente"],
      fuente: DEL_DUENO,
    },
    "ventas.ticket.estado.saldado_con_nota_de_credito": {
      usos: ["estado de una venta a cuenta saldada con nota de crédito"],
      fuente: DE_LA_NOTA_DE_CREDITO,
    },
    "ventas.ticket.estado.saldado_por_compensacion": {
      usos: ["estado de una venta a cuenta saldada por compensación"],
      fuente: DE_LA_COMPENSACION,
    },
    "ventas.ticket.venta_compensada_con_acceso": {
      usos: ["rechazo de «Anular» de una venta compensada, para quien puede compensar"],
      fuente: DE_LA_VENTA_COMPENSADA,
    },
    "ventas.ticket.anular_queda_a_favor": {
      usos: ["aviso de la hoja «Anular» de una venta a cuenta con pagos"],
      fuente: DE_LA_ANULACION_PAGADA,
    },
    "ventas.ticket.anular_queda_a_favor_en_parte": {
      usos: ["el mismo aviso cuando parte del saldo ya se usó en otra venta"],
      fuente: DEL_SALDO_USADO_EN_PARTE,
    },
    "ventas.ticket.cobros": { usos: ["encabezado de los cobros de la ficha"], fuente: DEL_DUENO },
    "ventas.cobro.cobrado": { usos: ["estado en la lista y la ficha"], fuente: DEL_DUENO },
    "ventas.ticket.anulado": { usos: ["estado y franja de la ficha anulada"], fuente: DEL_DUENO },
    "ventas.venta.total": { usos: ["total de la ficha"], fuente: DEL_DUENO },
    "ventas.ticket.volver": { usos: ["«‹» de la ficha"], fuente: DEL_DUENO },
    "ventas.ticket.imprimir_ticket": {
      usos: ["botón del pie de la ficha, solo si se puede imprimir"],
      fuente: DEL_DUENO,
    },
    "ventas.ticket.anular": { usos: ["botón del pie de la ficha"], fuente: DEL_DUENO },
    "ventas.venta.cancelar": {
      usos: ["botón de la hoja de anular, antes de «Anular»"],
      fuente: DEL_DUENO,
    },
    "ventas.ticket.devolver": {
      usos: [
        "botón del pie de la ficha de un ticket cobrado, título y botón de la hoja «Devolver»",
      ],
      fuente: DE_DEVOLVER,
    },
    "ventas.cobro.agregar_otro_medio": {
      usos: ["botón de la hoja «Devolver» que suma una línea con otro medio"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "ventas.cobro.medio": {
      usos: ["rótulo del medio de cada línea sumada en la hoja «Devolver»"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "ventas.cobro.cuenta_de_cobro": {
      usos: ["rótulo de la cuenta de cobro de cada línea sumada en la hoja «Devolver»"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "ventas.cobro.importe": {
      usos: ["rótulo del importe de cada línea sumada en la hoja «Devolver»"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "catalogo.dato.sin_elegir": {
      usos: ["opción vacía de los selectores de la hoja «Devolver»"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "ventas.venta.quitar": {
      usos: ["botón que quita una línea sumada en la hoja «Devolver»"],
      fuente: DE_DEVOLVER_OTRO_MEDIO,
    },
    "ventas.ticket.devoluciones": {
      usos: ["encabezado de las devoluciones hechas en la ficha"],
      fuente: DE_DEVOLVER,
    },
    "ventas.ticket.anular_y_devolver": {
      usos: ["título y botón de la hoja de anular un ticket cobrado"],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.devuelto_en_parte_antes": {
      usos: [
        "rótulo de lo ya devuelto por «Devolver», con su importe, en la hoja de anular un ticket cobrado",
      ],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.se_devuelve_en_caja": {
      usos: [
        "rótulo de la lista de lo que se devuelve por medio en la hoja de anular un ticket cobrado",
      ],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.ticket.abrir_la_caja_para_devolver": {
      usos: [
        "aviso de la hoja de anular un ticket cobrado sin una caja abierta de la sucursal; no se ofrece anular",
      ],
      fuente: DE_ANULAR_COBRADO,
    },
    "caja.pantalla.titulo": {
      usos: [
        "rótulo «Caja» de la caja de donde sale la devolución, en la hoja de anular un ticket cobrado",
      ],
      fuente: DE_ANULAR_COBRADO,
    },
    "ventas.error.accion_no_permitida": {
      usos: ["aviso de la ficha releída tras un rechazo y errores de la hoja"],
      fuente: DEL_DUENO,
    },
    "ventas.error.ticket_con_factura_vigente": {
      usos: ["rechazo de anular dentro de la hoja"],
      fuente: DEL_DUENO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeTicketsDelDia;

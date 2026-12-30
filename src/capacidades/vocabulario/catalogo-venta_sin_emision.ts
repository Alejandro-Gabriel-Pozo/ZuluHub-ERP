import type { FuenteDeTexto, UsosDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos del módulo `venta_sin_emision` («Comprobantes de venta cargados»; prefijo `ventas_cargadas.`). Nace con los tres que necesita la frontera del servidor de CVC-3a-1: el genérico y los dos avisos que
 * la maqueta aprobada (v14) redacta para los puntos de venta externos y los conceptos (DEC-CVC-012; los tres de CVC-3a-1, DEC-CVC-027). CVC-3a-2 suma los trece de las pantallas «Administrar», «Puntos de venta externos»
 * y «Conceptos»: «Administrar» por DEC-CVC-034 y los doce de la maqueta v14 por DEC-CVC-012, todos TEXTUALES en la ficha (`FICHA-CVC-3a-2-administrar-puntos-de-venta-y-conceptos.md`), aceptados por delegación
 * (fila 173, DEC-CVC-037). Cada pantalla de CVC-3 suma acá los suyos, cada uno con su fuente verificable.
 */
const ARCHIVO_DE_LA_PAGINA = "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts";
const usoDe = (nombre: string): UsosDeTexto => [
  { como: "FUNCION", archivo: ARCHIVO_DE_LA_PAGINA, nombre },
];
const ARCHIVO_DE_LA_CARGA =
  "apps/web/ui/plantillas/ventas-cargadas/textos-de-la-carga-de-comprobante.ts";
const usoDeLaCarga = (nombre: string): UsosDeTexto => [
  { como: "FUNCION", archivo: ARCHIVO_DE_LA_CARGA, nombre },
];
const deLosTickets = (porDefecto: string) => ({
  porDefecto,
  usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
  fuente: { decision: "DEC-VEN-131" } as const,
});
const ARCHIVO_DE_ANULAR = "apps/web/ui/plantillas/ventas-cargadas/textos-de-anular-comprobante.ts";
const usoDeAnular = (nombre: string): UsosDeTexto => [
  { como: "FUNCION", archivo: ARCHIVO_DE_ANULAR, nombre },
];
const ARCHIVO_DE_CORREGIR =
  "apps/web/ui/plantillas/ventas-cargadas/textos-de-corregir-comprobante.ts";
const usoDeCorregir = (nombre: string): UsosDeTexto => [
  { como: "FUNCION", archivo: ARCHIVO_DE_CORREGIR, nombre },
];
const DE_LA_MAQUETA: FuenteDeTexto = { decision: "DEC-CVC-012" };
const ARCHIVO_DE_LOS_COBROS = "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts";
const usoDeLosCobros: UsosDeTexto = [
  { como: "FUNCION", archivo: ARCHIVO_DE_LOS_COBROS, nombre: "textosDeCobros" },
];
/** CVC-3, el selector de cobros: los textos de la maqueta v14. */
const delSelector = (porDefecto: string, fuente: FuenteDeTexto = DE_LA_MAQUETA) => ({
  porDefecto,
  usos: usoDeLosCobros,
  fuente,
});
/** CVC-3: los que la maqueta no redacta, aceptados por delegación (DEC-CVC-065). */
const DEL_SELECTOR: FuenteDeTexto = { decision: "DEC-CVC-065" };
const ARCHIVO_DE_LA_LISTA =
  "apps/web/ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados.ts";
const usoDeLaLista = (nombre: string): UsosDeTexto => [
  { como: "FUNCION", archivo: ARCHIVO_DE_LA_LISTA, nombre },
];
/** CVC-3b-2: los diez textos de la lista y el detalle aceptados por delegación (fila 173) con el texto de la maqueta v14. */
const DE_LA_LISTA: FuenteDeTexto = { decision: "DEC-CVC-038" };
/** CVC-3b-3: el texto «Neto gravado» del detalle, aceptado por delegación (fila 173). */
const DEL_DETALLE: FuenteDeTexto = { decision: "DEC-CVC-042" };
export const TEXTOS_DE_VENTA_SIN_EMISION = {
  // El genérico aprobado por el dueño el 30/10/2026 («Interfaz sobria»: mensaje genérico antes que uno por acción; `CLAUDE.md`): el mismo texto ya aprobado de `caja.error.accion_no_permitida`. Todo lo que
  // el dominio rechaza y la maqueta no redacta sale con este.
  "ventas_cargadas.error.accion_no_permitida": { porDefecto: "Esta acción no está permitida" },
  // F8, lado de CVC: el número del punto externo ya es el de un punto del sistema ACTIVO de la empresa (DEC-CVC-012, brief F8; control «emitido o externo, nunca los dos», DEC-CVC-014).
  "ventas_cargadas.error.punto_del_sistema": {
    porDefecto: "Ese número ya es un punto de venta del sistema de tu empresa; usá otro.",
  },
  // Alta de un concepto con un nombre que la empresa ya tiene (maqueta v14, fila 33 del inventario; DEC-CVC-012).
  "ventas_cargadas.error.concepto_ya_existe": {
    porDefecto: "Ya existe un concepto con ese nombre.",
  },
  // CVC-3c-1: la carga de un número que ya está cargado en ese punto y tipo (maqueta v14, f7; DEC-CVC-012).
  "ventas_cargadas.error.numero_repetido": {
    porDefecto: "Ese número ya está cargado en este punto de venta. Revisá el número de tu papel.",
    largoMaximo: 120,
    fuente: { decision: "DEC-CVC-012" },
  },
  // 0242: los tickets a cuenta sin facturar del cliente (DEC-VEN-131).
  "ventas_cargadas.error.falta_elegir_tickets": {
    porDefecto: "Elegí si la factura incluye tickets o es deuda nueva.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: { decision: "DEC-VEN-131" },
  },
  "ventas_cargadas.error.ticket_no_disponible": {
    porDefecto: "Ese ticket ya está en otra factura. Volvé a elegir.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: { decision: "DEC-VEN-131" },
  },
  "ventas_cargadas.error.cobro_de_venta_facturada": {
    porDefecto:
      "Esa venta ya tiene factura electrónica. Anulala con una nota de crédito o pedíselo a quien pueda hacerlas.",
    largoMaximo: 160,
    usos: "pendiente",
    fuente: { decision: "DEC-CVC-064" },
  },
  "ventas_cargadas.error.factura_menor_que_tickets": {
    porDefecto: "La factura es por menos que los tickets elegidos. Revisá los tickets o el total.",
    largoMaximo: 120,
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: { decision: "DEC-VEN-131" },
  },
  // 0242: la pregunta de los tickets sin facturar (textos aceptados por delegación, DEC-VEN-131).
  "ventas_cargadas.tickets.titulo": deLosTickets("Este cliente tiene tickets sin facturar"),
  "ventas_cargadas.tickets.incluye": deLosTickets("La factura incluye estos tickets"),
  "ventas_cargadas.tickets.deuda_nueva": deLosTickets("Es deuda nueva"),
  "ventas_cargadas.tickets.ticket": {
    ...deLosTickets("Ticket N.º {numero} · {fecha} · $ {importe}"),
    marcadores: ["numero", "fecha", "importe"],
  },
  "ventas_cargadas.tickets.se_suma": {
    ...deLosTickets("Se suma a la cuenta: $ {importe}"),
    marcadores: ["importe"],
  },
  // CVC-3c-2: la pantalla «Cargar comprobante» (maqueta v14, f2 a f16 y f49; DEC-CVC-012). Los dos últimos los aceptó el orquestador por delegación (fila 173, DEC-CVC-046).
  "ventas_cargadas.accion.cargar": {
    porDefecto: "Cargar comprobante",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.numero": {
    porDefecto: "Número",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.numero_sugerido": {
    porDefecto:
      "Precargado con el siguiente al último cargado: {numero}. Es editable: poné el número de tu papel.",
    marcadores: ["numero"],
    largoMaximo: 160,
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.concepto": {
    porDefecto: "Concepto",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.importe": {
    porDefecto: "Importe",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.importe_sin_iva": {
    porDefecto: "Importe sin IVA.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.importe_con_iva": {
    porDefecto: "El importe del papel, con IVA incluido: el sistema separa el neto y el IVA.",
    largoMaximo: 120,
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.agregar_concepto": {
    porDefecto: "Agregar concepto",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.alicuota": {
    porDefecto: "Alícuota",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.numero_de_documento": {
    porDefecto: "Número de documento",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.cae": {
    porDefecto: "CAE informado",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.cae_ayuda": {
    porDefecto: "Lo escribís vos (opcional): no se valida contra ARCA.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.pendiente_de_cobro": {
    porDefecto: "Pendiente de cobro",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.guardado": {
    porDefecto: "Comprobante guardado",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.sin_conceptos": {
    porDefecto: "Pedí a un gerente o administrador que cree el concepto que falta.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  // CVC-3c-3: la nota de crédito muestra lo que todavía se puede acreditar de su factura (maqueta v14, f48; DEC-CVC-012).
  "ventas_cargadas.carga.acreditable": {
    porDefecto: "Se puede acreditar todavía",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.carga.sin_puntos": {
    porDefecto: "Todavía no hay puntos de venta externos en esta sucursal.",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: { decision: "DEC-CVC-046" },
  },
  "ventas_cargadas.carga.cargar_otro": {
    porDefecto: "Cargar otro",
    usos: usoDeLaCarga("textosDeLaCargaDeComprobante"),
    fuente: { decision: "DEC-CVC-046" },
  },
  // CVC-3d-2a: la pantalla de anular (maqueta v14, estados 6 y 6b, f18; DEC-CVC-012) y la orientación que aceptó el orquestador por delegación (DEC-CVC-049).
  "ventas_cargadas.accion.anular": {
    porDefecto: "Anular",
    usos: usoDeAnular("textosDeAnularComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.anular.titulo": {
    porDefecto: "Anular · {comprobante}",
    marcadores: ["comprobante"],
    usos: usoDeAnular("textosDeAnularComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.anular.motivo": {
    porDefecto: "Motivo",
    usos: [
      { como: "FUNCION", archivo: ARCHIVO_DE_ANULAR, nombre: "textosDeAnularComprobante" },
      { como: "FUNCION", archivo: ARCHIVO_DE_CORREGIR, nombre: "textosDeCorregirComprobante" },
    ],
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.anular.primero_la_nota": {
    porDefecto: "Primero se anula la nota.",
    usos: usoDeAnular("textosDeAnularComprobante"),
    fuente: { decision: "DEC-CVC-049" },
  },
  // CVC-3d-2b: la pantalla de corregir (maqueta v14, estado 6, f18 y f19; DEC-CVC-012). «Motivo» es el mismo de anular.
  "ventas_cargadas.accion.corregir": {
    porDefecto: "Corregir",
    usos: usoDeCorregir("textosDeCorregirComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.corregir.titulo": {
    porDefecto: "Corregir · {comprobante}",
    marcadores: ["comprobante"],
    usos: usoDeCorregir("textosDeCorregirComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.corregir.ayuda": {
    porDefecto:
      "Queda registrado quién, cuándo y por qué. El número anterior queda anulado y libre.",
    largoMaximo: 120,
    usos: usoDeCorregir("textosDeCorregirComprobante"),
    fuente: DE_LA_MAQUETA,
  },
  // CVC-3d-1: anular una factura que tiene notas vigentes (maqueta v14, f50; DEC-CVC-012) y corregir uno que otra persona ya anuló (aceptado por delegación, DEC-CVC-049; calcado de «Ese ticket ya está anulado.»).
  "ventas_cargadas.error.factura_con_notas": {
    porDefecto: "No se puede anular: tiene notas vigentes.",
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.error.ya_anulado": {
    porDefecto: "Este comprobante ya está anulado.",
    fuente: { decision: "DEC-CVC-049" },
  },
  // CVC-3a-2: el botón de la página anfitriona y el título de su panel lateral (DEC-CVC-034: la opción C del dueño; el texto lo aceptó el orquestador por delegación, DEC-CVC-037).
  "ventas_cargadas.accion.administrar": {
    porDefecto: "Administrar",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: { decision: "DEC-CVC-034" },
  },
  // Pantalla «Puntos de venta externos» (maqueta v14, filas 21, 47 y 58; DEC-CVC-012). El «Número inicial · {tipo}» lleva el nombre del tipo que ya arma Facturación («Factura A»).
  "ventas_cargadas.puntos.titulo": {
    porDefecto: "Puntos de venta externos",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.puntos.alta_titulo": {
    porDefecto: "Alta de punto de venta externo",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.puntos.numero": {
    porDefecto: "Número del punto de venta externo",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.puntos.emisor": {
    porDefecto: "Emisor",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.puntos.una_sola_sucursal": {
    porDefecto: "Cada punto de venta pertenece a una sola sucursal.",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.puntos.numero_inicial": {
    porDefecto: "Número inicial · {tipo}",
    marcadores: ["tipo"],
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  // Pantalla «Conceptos» (maqueta v14, filas 30 y 32; DEC-CVC-012). La alícuota en la lista lleva el valor que ya trae `catalogo.alicuota.*` (con su «%»): se ve «Alícuota por defecto 10,5 %».
  "ventas_cargadas.conceptos.titulo": {
    porDefecto: "Conceptos",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.conceptos.nuevo": {
    porDefecto: "Nuevo concepto",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.conceptos.de_la_empresa": {
    porDefecto: "Conceptos de la empresa",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.conceptos.alicuota_por_defecto": {
    porDefecto: "Alícuota por defecto",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.conceptos.alicuota_en_lista": {
    porDefecto: "Alícuota por defecto {alicuota}",
    marcadores: ["alicuota"],
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.conceptos.vacio": {
    porDefecto: "Todavía no hay conceptos. Creá el primero.",
    usos: usoDe("textosDeVentasCargadas"),
    fuente: DE_LA_MAQUETA,
  },
  // CVC-3b-2: la lista y el detalle de los comprobantes cargados (maqueta v14, estados 2 y 5; aceptados por delegación, DEC-CVC-038). Los de «{numero}» llevan el número ya armado («00003-00000430»).
  "ventas_cargadas.lista.reemplazada_por": {
    porDefecto: "Reemplazada por la {numero}",
    marcadores: ["numero"],
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.lista.sobre_la_factura": {
    porDefecto: "Sobre la factura {numero}",
    marcadores: ["numero"],
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.filtro.punto_de_venta": {
    porDefecto: "Punto de venta externo",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.estado.cargado": {
    porDefecto: "Cargado",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.notas_sobre_la_factura": {
    porDefecto: "Notas sobre esta factura",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.historia": {
    porDefecto: "Historia",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.reemplaza_a": {
    porDefecto: "Reemplaza a la {numero}",
    marcadores: ["numero"],
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.neto_gravado": {
    porDefecto: "Neto gravado",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DEL_DETALLE,
  },
  "ventas_cargadas.detalle.medio_de_pago": {
    porDefecto: "Medio de pago",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.registrado_por": {
    porDefecto: "Registrado por {persona} · {fecha}",
    marcadores: ["persona", "fecha"],
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  "ventas_cargadas.detalle.corregido_por": {
    porDefecto: "Corregido por {persona} · {fecha} · Motivo: {motivo}",
    marcadores: ["persona", "fecha", "motivo"],
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_LISTA,
  },
  // SUPUESTO (DEC-CVC-039, pendiente del dueño): los tres tipos que solo entran por el importador se rotulan con el nombre oficial de ARCA (códigos 81, 83 y 195). Revertir: estas tres líneas.
  "ventas_cargadas.tipo.tique_factura_a": {
    porDefecto: "Tique factura A",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: { decision: "DEC-CVC-039" },
  },
  "ventas_cargadas.tipo.tique": {
    porDefecto: "Tique",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: { decision: "DEC-CVC-039" },
  },
  "ventas_cargadas.tipo.factura_t": {
    porDefecto: "Factura T",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: { decision: "DEC-CVC-039" },
  },
  // CVC-3: «Elegir cobros», vincular y desvincular.
  "ventas_cargadas.cobros.titulo": delSelector("Cobros de esta factura"),
  "ventas_cargadas.cobros.elegir": delSelector("Elegir cobros"),
  "ventas_cargadas.cobros.para_vincular": delSelector("Cobros para vincular"),
  "ventas_cargadas.cobros.vincular": delSelector("Vincular"),
  "ventas_cargadas.cobros.tipo": delSelector("Tipo de cobro"),
  "ventas_cargadas.cobros.ingreso_de_dinero": delSelector("Ingreso de dinero"),
  "ventas_cargadas.cobros.ticket": delSelector("Ticket"),
  "ventas_cargadas.cobros.ticket_numero": {
    ...delSelector("Ticket {numero}"),
    marcadores: ["numero"],
  },
  "ventas_cargadas.cobros.ya_esta_en": {
    ...delSelector("Ya está en la factura {numero}"),
    marcadores: ["numero"],
  },
  "ventas_cargadas.cobros.buscar": delSelector("Buscar por número o importe"),
  "ventas_cargadas.cobros.sin_cobros": delSelector(
    "Sin cobros vinculados: elegí el medio de pago.",
  ),
  "ventas_cargadas.cobros.queda_sin_cobro": delSelector(
    "Esta factura queda sin cobro vinculado hasta que se registre el cobro.",
    { decision: "DEC-CVC-015" },
  ),
  "ventas_cargadas.cobros.medio_derivado": delSelector("Sale de los cobros vinculados."),
  "ventas_cargadas.cobros.diferencia_contra_la_caja": delSelector("Diferencia contra la caja"),
  "ventas_cargadas.cobros.vinculados": delSelector("Cobros vinculados"),
  "ventas_cargadas.cobros.seleccionado": delSelector("Seleccionado", DEL_SELECTOR),
  "ventas_cargadas.cobros.total_de_la_factura": delSelector("Total de la factura", DEL_SELECTOR),
  "ventas_cargadas.cobros.diferencia": delSelector("Diferencia", DEL_SELECTOR),
  "ventas_cargadas.cobros.desvincular": delSelector("Desvincular", DEL_SELECTOR),
  "ventas_cargadas.cobros.suma": delSelector("Suma de cobros", DEL_SELECTOR),
  "ventas_cargadas.cobros.vacio": delSelector("No hay cobros para vincular.", DEL_SELECTOR),
  "ventas_cargadas.lista.sin_cobro_vinculado": {
    porDefecto: "Sin cobro vinculado",
    usos: usoDeLaLista("textosDeComprobantesCargados"),
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.error.cobro_ya_vinculado": delSelector(
    "Ese cobro ya está en otra factura. Elegí otro.",
    DEL_SELECTOR,
  ),
  "ventas_cargadas.error.cobro_en_nota_de_credito": delSelector(
    "A una nota de crédito no se le vinculan cobros. Vinculalo a la factura.",
    DEL_SELECTOR,
  ),
  "ventas_cargadas.error.unico_cobro": delSelector(
    "Para cambiar el único cobro, corregí la factura.",
    DEL_SELECTOR,
  ),
} as const;

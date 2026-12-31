import type { FuenteDeTexto, UsosDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de «Comprobantes de venta cargados» del selector de cobros (CVC-3; prefijo `ventas_cargadas.`): los de la maqueta v14 (DEC-CVC-012 y 015) y los aceptados por delegación (DEC-CVC-065). Van en su
 * archivo y la parte del módulo (`catalogo-venta_sin_emision.ts`) los incorpora.
 */
const usoDeLosCobros: UsosDeTexto = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts",
    nombre: "textosDeCobros",
  },
];
const usoDeLaLista: UsosDeTexto = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/ventas-cargadas/textos-de-comprobantes-cargados.ts",
    nombre: "textosDeComprobantesCargados",
  },
];
const DE_LA_MAQUETA: FuenteDeTexto = { decision: "DEC-CVC-012" };
const delSelector = (porDefecto: string, fuente: FuenteDeTexto = DE_LA_MAQUETA) => ({
  porDefecto,
  usos: usoDeLosCobros,
  fuente,
});
/** Los que la maqueta no redacta. */
const DEL_SELECTOR: FuenteDeTexto = { decision: "DEC-CVC-065" };

export const TEXTOS_DE_VENTA_SIN_EMISION_COBROS = {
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
  // SUPUESTO (DEC-CVC-065), a la hoja del dueño: la nota de débito, el tique y la factura T no se corrigen.
  "ventas_cargadas.cobros.unico_sin_corregir": delSelector(
    "Para cambiar el único cobro, anulá el comprobante y cargalo de nuevo.",
    DEL_SELECTOR,
  ),
  "ventas_cargadas.lista.sin_cobro_vinculado": {
    porDefecto: "Sin cobro vinculado",
    usos: usoDeLaLista,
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

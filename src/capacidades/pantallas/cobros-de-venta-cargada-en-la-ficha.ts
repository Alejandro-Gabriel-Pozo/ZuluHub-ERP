/**
 * La parte de la ficha de «Comprobantes de venta cargados» que es del selector de cobros (CVC-3): sus archivos, botones y textos, que la ficha del módulo suma a los suyos. Sin rutas nuevas: «Elegir cobros» en la
 * carga, la corrección y el detalle abre la hoja «Cobros para vincular»; el detalle muestra «Cobros vinculados» y «Desvincular» con motivo (gerente y administrador); la lista marca «Sin cobro vinculado». En una
 * nota de crédito no se ofrece (DEC-CVC-066). No están el filtro ni la línea de cliente o «Pagó» de la maqueta (la lectura no tiene la fuente).
 */
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts";
const FUENTE = {
  decidio:
    "el dueño (maqueta v14, DEC-CVC-012 y DEC-CVC-015) y, los que la maqueta no redacta, el orquestador por la delegación de textos (DEC-CVC-065)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md §6; arquitectura/decisiones/registro/DEC-CVC-065.json",
};
const delSelector = (que: string) => ({ usos: [USO, que], fuente: FUENTE });

export const ARCHIVOS_DE_LOS_COBROS = [
  "apps/web/servidor/cobros-de-ventas-cargadas.ts",
  "apps/web/ui/plantillas/ventas-cargadas/CobrosDelDetalle.cliente.tsx",
  "apps/web/ui/plantillas/ventas-cargadas/CobrosDelFormulario.cliente.tsx",
  "apps/web/ui/plantillas/ventas-cargadas/SelectorDeCobros.cliente.tsx",
  "apps/web/ui/plantillas/ventas-cargadas/modelo-de-cobros.ts",
  "apps/web/ui/plantillas/ventas-cargadas/textos-de-cobros.ts",
] as const;

export const BOTONES_DE_LOS_COBROS = [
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
] as const;

export const TEXTOS_DE_LOS_COBROS = {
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
  "ventas_cargadas.cobros.unico_sin_corregir": delSelector(
    "el último cobro de un comprobante que no se corrige",
  ),
  "ventas_cargadas.lista.sin_cobro_vinculado": delSelector("marca de una factura sin cobro"),
  "ventas_cargadas.error.cobro_ya_vinculado": delSelector("rechazo al vincular un cobro tomado"),
  "ventas_cargadas.error.cobro_en_nota_de_credito": delSelector("rechazo en una nota de crédito"),
  "ventas_cargadas.error.unico_cobro": delSelector("el último cobro de una factura"),
} as const;

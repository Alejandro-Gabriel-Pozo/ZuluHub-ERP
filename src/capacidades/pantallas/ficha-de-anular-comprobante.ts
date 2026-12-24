import type { FichaDeVentasCargadas } from "./ficha-de-ventas-cargadas";

/**
 * LA FICHA DE LA PANTALLA «ANULAR» DE UN COMPROBANTE CARGADO (DDD:174: toda pantalla nueva nace con ficha; CVC-3d-2a; ficha de diseño `FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md` §2). Una ruta,
 * `/ventas-cargadas/{id}/anular`: el comprobante, el motivo y «Anular»; con notas vigentes dice «No se puede anular: tiene notas vigentes.», las muestra y orienta «Primero se anula la nota.» sin ofrecer «Anular». El botón «Anular»
 * del detalle se ofrece solo con `ventas_cargadas.anular` (gerente y administrador; el operador no) y en un comprobante que no está anulado. «Corregir» llega en 3d-2b.
 * La comprueba `test/web/ficha-de-anular-comprobante.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note.
 *
 * SUPUESTOS DE 3d-2a (DEC-CVC-050): pantalla propia y no modal; sin confirmación aparte (el motivo y el botón apagado hasta escribirlo son la confirmación); un comprobante ya anulado se ve como siempre, sin formulario. El «Volver» lo pone el armazón (DEC-PAN-132).
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para el inventario de textos de CVC-3d",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md §6.B; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-012.json",
} as const;
const DELEGADO = {
  decidio:
    "el orquestador por la delegación del dueño del 15/11/2026 (fila 173), el 09/12/2026: un texto que no cambia dinero ni lo fiscal",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md §6.C; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-049.json",
} as const;
const YA_EXISTENTE = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (src/capacidades/vocabulario/catalogo-venta_sin_emision.ts: «Notas sobre esta factura»)",
} as const;
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-anular-comprobante.ts";

export const FICHA_DE_ANULAR_COMPROBANTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/[id]/anular/page.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDeAnularComprobante.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeAnularComprobante.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-anular-comprobante.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-anular",
      ruta: "/ventas-cargadas/{id}/anular",
      titulo: "ventas_cargadas.anular.titulo",
      acceso: "ventas_cargadas.anular",
    },
  ],
  botones: [
    {
      id: "anular-del-detalle",
      texto: "ventas_cargadas.accion.anular",
      hace: { navega: "/ventas-cargadas/{id}/anular" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.anular",
    },
    {
      id: "confirmar-la-anulacion",
      texto: "ventas_cargadas.accion.anular",
      hace: { envia: "ventas_cargadas.anular" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.anular",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "ventas_cargadas.accion.anular": {
      usos: [USO, "botón del detalle y de la pantalla de anular"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.anular.titulo": {
      usos: [USO, "título de la pantalla: «Anular · {comprobante}»"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.anular.motivo": { usos: [USO, "rótulo del motivo"], fuente: DE_LA_MAQUETA },
    "ventas_cargadas.anular.primero_la_nota": {
      usos: [USO, "orientación cuando hay notas vigentes"],
      fuente: DELEGADO,
    },
    "ventas_cargadas.error.factura_con_notas": {
      usos: [USO, "rechazo de anular una factura con notas vigentes (también al forzarlo)"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.detalle.notas_sobre_la_factura": {
      usos: [USO, "título de las notas vigentes"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVentasCargadas;

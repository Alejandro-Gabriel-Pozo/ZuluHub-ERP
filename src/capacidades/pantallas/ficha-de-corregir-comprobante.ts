import type { FichaDeVentasCargadas } from "./ficha-de-ventas-cargadas";

/**
 * LA FICHA DE LA PANTALLA «CORREGIR» UNA FACTURA CARGADA (DDD:174: toda pantalla nueva nace con ficha; CVC-3d-2b; ficha de diseño `FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md` §3). Una ruta,
 * `/ventas-cargadas/{id}/corregir`: el MISMO formulario de la carga (sus campos y sus datos son los de `ficha-de-carga-de-comprobante.ts`) precargado con lo que dice la factura, más el motivo con su ayuda; sin elegir la clase
 * ni el cobro (el servidor conserva el del anterior, DEC-CVC-020). El botón «Corregir» del detalle se ofrece solo con `ventas_cargadas.corregir` (gerente y administrador; el operador no) y en una factura A, B o C que no está anulada.
 * La comprueba `test/web/ficha-de-corregir-comprobante.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note.
 *
 * SUPUESTOS DE 3d-2b (DEC-CVC-051): solo facturas A, B o C (una nota o un tique se anula y se carga de nuevo); el número que se precarga es el del propio comprobante (queda libre al anularse) y no se muestra la ayuda «Precargado con el siguiente…».
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para el inventario de textos de CVC-3d",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-3d-corregir-y-anular-un-comprobante-cargado.md §6.B; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-012.json",
} as const;
const YA_EXISTENTE = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (src/capacidades/vocabulario/catalogo-caja.ts: «Guardar»)",
} as const;
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-corregir-comprobante.ts";

export const FICHA_DE_CORREGIR_COMPROBANTE = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/[id]/corregir/page.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeCorregirComprobante.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-corregir-comprobante.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-corregir-comprobante.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-corregir",
      ruta: "/ventas-cargadas/{id}/corregir",
      titulo: "ventas_cargadas.corregir.titulo",
      acceso: "ventas_cargadas.corregir",
    },
  ],
  botones: [
    {
      id: "corregir-del-detalle",
      texto: "ventas_cargadas.accion.corregir",
      hace: { navega: "/ventas-cargadas/{id}/corregir" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.corregir",
    },
    {
      id: "guardar-la-correccion",
      texto: "caja.accion.guardar",
      hace: { envia: "ventas_cargadas.corregir" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.corregir",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "ventas_cargadas.accion.corregir": {
      usos: [USO, "botón del detalle de una factura cargada"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.corregir.titulo": {
      usos: [USO, "título de la pantalla: «Corregir · {comprobante}»"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.corregir.ayuda": {
      usos: [USO, "ayuda bajo el motivo"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.anular.motivo": {
      usos: [USO, "rótulo del motivo (el mismo de anular)"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.guardar": { usos: [USO, "botón Guardar"], fuente: YA_EXISTENTE },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVentasCargadas;

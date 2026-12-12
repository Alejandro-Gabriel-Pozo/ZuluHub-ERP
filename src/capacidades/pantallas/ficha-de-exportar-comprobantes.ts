import type { FichaDeVentasCargadas } from "./ficha-de-ventas-cargadas";

/**
 * LA FICHA DEL ENLACE «EXPORTAR» DE LA LISTA DE COMPROBANTES CARGADOS (DDD:174: todo control nuevo de una pantalla nace con ficha; CVC-5-2). No hay pantalla nueva: es UN enlace de la lista, que lleva a la descarga
 * `/ventas-cargadas/exportar` (una ruta de descarga, no una página) con el período (`desde` y `hasta`) y la sucursal que la lista ya tiene aplicados. Se ofrece solo con `ventas_cargadas.exportar` (gerente y administrador;
 * el operador no) Y con un período aplicado (el período es obligatorio y no se supone: sin fechas no se dibuja). Sin texto nuevo: reutiliza «Exportar» de la exportación de compras (orden de Padre, 12/12/2026).
 * La comprueba `test/web/ficha-de-exportar-comprobantes.test.ts`. Previene: un botón o un texto que nadie aprobó y un permiso que se ensancha sin que la ficha lo note.
 *
 * SUPUESTOS DE 5-2 (DEC-CVC-056): el enlace baja el Excel (el CSV se pide con `formato=csv` en la dirección, sin botón propio); la descarga lleva la sucursal ACTIVA de la lista, nunca «todas»; el servidor valida de nuevo permiso,
 * empresa, sucursal y fechas. Costo de revertir: quitar el enlace de la lista (la ruta de descarga sigue funcionando).
 */

const YA_EXISTENTE = {
  decidio:
    "el dueño: texto ya aprobado y en uso en la exportación de compras (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`compras.exportacion.exportar` en src/capacidades/vocabulario/textos-de-exportacion-de-compras.ts)",
} as const;
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts";

export const FICHA_DE_EXPORTAR_COMPROBANTES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/exportar/route.ts",
    "apps/web/ui/plantillas/ventas-cargadas/PantallaDeComprobantesDeVentaCargados.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas.ts",
  ],
  pantallas: [],
  botones: [
    {
      id: "exportar-de-la-lista",
      texto: "compras.exportacion.exportar",
      hace: { navega: "/ventas-cargadas/exportar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.exportar",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.exportacion.exportar": {
      usos: [USO, "enlace «Exportar» de la lista, solo con un período aplicado"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDeVentasCargadas;

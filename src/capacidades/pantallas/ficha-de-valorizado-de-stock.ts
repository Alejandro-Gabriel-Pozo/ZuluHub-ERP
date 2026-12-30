import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PESTAÑA «VALORIZADO» DE STOCK (lectura; DEC-STK-009; DDD:174: toda pantalla tiene su ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, los botones, los estados y cada texto
 * con SU uso y SU fuente. Misma forma que `ficha-de-mesas.ts` y la comprueba `ficha-de-existencias-y-movimientos.test.ts` contra el catálogo de textos.
 * Muestra el stock valorizado de HOY del depósito elegido de la sucursal elegida: el total y, por artículo, su existencia, su costo por unidad y su valor (existencia × costo). Lo que no tiene costo sale con «Sin costo»
 * y sus unidades aparte, nunca como cero ni dentro del total; con unidades sin costo el total lleva la misma marca. Solo lectura; con `stock.exportar`, el enlace «Exportar» baja las existencias de la sucursal a Excel. La pestaña se ofrece solo con `costos.ver` (gerente y administrador) y el servidor
 * lo vuelve a exigir en la consulta. El depósito se elige con enlaces (DEC-1023) y la sucursal la fija el servidor. Los importes son texto decimal en pesos: la pantalla no suma ni redondea.
 * Previene: un texto que nadie aprobó, un costo que ve quien no debe, o un artículo sin costo contado como valor cero.
 */

const VALORIZADO_DEL_DUENO = {
  decidio:
    "el dueño, 16/11/2026 (fila 194, punto 5A: «reportes mínimos (ventas, caja, stock valorizado)»); el rótulo «Valorizado» y el alcance los acepta el orquestador por delegación del dueño (fila 173); DEC-STK-009",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-009.json; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md fila 194",
} as const;
const MAQUETA_DE_STOCK = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la tabla «Textos nuevos» de la maqueta `stock.html`; decisión D125 de Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta stock.html (tabla «Textos nuevos», filas «Pantallas» y «Movimientos»)",
} as const;
const CARGA_INICIAL_APROBADA = {
  decidio:
    "el dueño, 25/11/2026 (fila 449: «Valor» de la carga inicial); su reutilización la acepta el orquestador por delegación del dueño (fila 173); DEC-STK-003 y DEC-STK-009",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-003.json; arquitectura/decisiones/registro/DEC-STK-009.json",
} as const;
const TOTAL_YA_APROBADO = {
  decidio:
    "el dueño (texto «Total» de las ventas, ya aprobado); su reutilización la acepta el orquestador por delegación del dueño (fila 173); DEC-STK-009",
  donde:
    "arquitectura/decisiones/registro/DEC-STK-009.json; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md",
} as const;
const SIGUIENTE_YA_APROBADO = {
  decidio:
    "el dueño, 03/11/2026 (cuestionario «Certificado», «Siguiente»); su reutilización la aceptó el orquestador por delegación del dueño (fila 173; DEC-1023)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (03/11/2026, «Siguiente»); arquitectura/decisiones/registro/DEC-1023.json",
} as const;
const DESCARGA_A_EXCEL = {
  decidio:
    "textos ya aprobados por el dueño que se reutilizan para la descarga a Excel (DEC-STK-045, pendiente de su OK)",
  donde: "arquitectura/decisiones/registro/DEC-STK-045.json",
} as const;
const USO_DE_LA_PANTALLA = "PantallaDeValorizado.tsx";

export const FICHA_DE_VALORIZADO_DE_STOCK = {
  archivos: [
    "apps/web/app/s/app/(operacion)/stock/valorizado/page.tsx",
    "apps/web/ui/plantillas/stock/valorizado/PantallaDeValorizado.tsx",
    "apps/web/ui/plantillas/stock/valorizado/modelo-de-valorizado.ts",
    "apps/web/ui/plantillas/stock/lectura/SelectorDeDeposito.tsx",
    "apps/web/ui/plantillas/stock/lectura/modelo-de-lectura.ts",
  ],
  rutas: ["/stock/valorizado"],
  titulo: "stock.valorizado.pantalla",
  acceso: "costos.ver",
  botones: [
    {
      id: "exportar",
      texto: "compras.exportacion.exportar",
      hace: { navega: "/stock/valorizado/exportar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.exportacion.exportar": {
      usos: ["enlace que baja las existencias valorizadas a Excel (solo con `stock.exportar`)"],
      fuente: DESCARGA_A_EXCEL,
    },
    "stock.valorizado.pantalla": {
      usos: ["título de la pantalla y de la pestaña"],
      fuente: VALORIZADO_DEL_DUENO,
    },
    "stock.pantalla.depositos": {
      usos: ["rótulo del selector de depósitos (enlaces)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.pantalla.existencia": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo de la existencia de cada artículo)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.accion.costo_por_unidad": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo del costo de cada artículo)"],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.accion.sin_costo": {
      usos: [
        USO_DE_LA_PANTALLA + " (marca de las unidades sin costo, en el artículo y en el total)",
      ],
      fuente: MAQUETA_DE_STOCK,
    },
    "stock.carga.valor": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo del valor de cada artículo)"],
      fuente: CARGA_INICIAL_APROBADA,
    },
    "ventas.venta.total": {
      usos: [USO_DE_LA_PANTALLA + " (rótulo del total del depósito)"],
      fuente: TOTAL_YA_APROBADO,
    },
    "fiscal.pantalla.config_cert_siguiente": {
      usos: [
        USO_DE_LA_PANTALLA + " (enlace a la página que sigue; se reutiliza el aprobado en fiscal)",
      ],
      fuente: SIGUIENTE_YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;

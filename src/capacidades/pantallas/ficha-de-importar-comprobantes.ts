import type { FichaDeVentasCargadas } from "./ficha-de-ventas-cargadas";

/**
 * LA FICHA DE LA PANTALLA DEL IMPORTADOR DE ARCA (DDD:174: toda pantalla nueva nace con ficha; CVC-7c; ficha de diseño `FICHA-CVC-7c-importador-desde-arca.md`). Una ruta, `/ventas-cargadas/importar`: elegir el reporte
 * (Excel o CSV) → «Ver vista previa» (agrupada por punto de venta de la sucursal de trabajo; no escribe comprobantes) → «Confirmar importación» (un lote por punto con filas nuevas, cada uno todo o nada) → resultado. Un archivo
 * rechazado entero dice por qué y no importa nada. Se llega por el botón «Subir reporte descargado de ARCA» de la lista, que se ofrece solo con `ventas_cargadas.importar` (gerente y administrador; el operador no). Sin menú.
 * La comprueba `test/web/ficha-de-importar-comprobantes.test.ts`. Previene: un botón o un texto que nadie aprobó y una ruta que se mueve sin que la ficha lo note.
 *
 * SUPUESTOS DE 7c (DEC-CVC-052 y DEC-CVC-054): la vista previa NO se guarda y confirmar vuelve a recibir el archivo (se compara su sha256); la persona elige el archivo UNA vez y la pantalla lo retiene; «Descartar» solo vuelve
 * al paso 1; un punto desactivado usa «Punto de venta no registrado»; las filas con problema muestran su número de fila del archivo sin rótulo propio (no hay texto aprobado para «Fila»); cuatro filas con problema por grupo
 * y «Ver las {n} restantes» despliega el resto (S-3 de la ficha). PENDIENTE del dueño: «Tipo de comprobante no soportado» (texto fiscal): el PR no se marca listo hasta tener su aprobación.
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño (aprobación de la maqueta v14, 08/12/2026, relayada por el orquestador): filas f41, f42, f43 y f54 del inventario",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-7c-importador-desde-arca.md §4; arquitectura/decisiones/registro/DEC-CVC-012.json",
} as const;
const DEL_INVENTARIO = {
  decidio:
    "el orquestador por la delegación del dueño del 15/11/2026 (fila 173), el 11/12/2026: textos que no cambian dinero ni permisos (el fiscal «Tipo de comprobante no soportado» queda pendiente del dueño)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/ventas/FICHA-CVC-7c-importador-desde-arca.md §5 y §6; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-CVC-054.json",
} as const;
const YA_EXISTENTE = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (src/capacidades/vocabulario/catalogo-venta_sin_emision.ts: «Punto de venta externo»)",
} as const;
const USO = "apps/web/ui/plantillas/ventas-cargadas/textos-de-importar-comprobantes.ts";

export const FICHA_DE_IMPORTAR_COMPROBANTES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/ventas-cargadas/importar/page.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/FormularioDelImportador.cliente.tsx",
    "apps/web/ui/plantillas/ventas-cargadas/modelo-de-importar-comprobantes.ts",
    "apps/web/ui/plantillas/ventas-cargadas/textos-de-importar-comprobantes.ts",
  ],
  pantallas: [
    {
      id: "ventas-cargadas-importar",
      ruta: "/ventas-cargadas/importar",
      titulo: "ventas_cargadas.importar.titulo",
      acceso: "ventas_cargadas.importar",
    },
  ],
  botones: [
    {
      id: "subir-reporte-de-la-lista",
      texto: "ventas_cargadas.importar.titulo",
      hace: { navega: "/ventas-cargadas/importar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.importar",
    },
    {
      id: "ver-la-vista-previa",
      texto: "ventas_cargadas.importar.ver_vista_previa",
      hace: { envia: "ventas_cargadas.importar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.importar",
    },
    {
      id: "confirmar-la-importacion",
      texto: "ventas_cargadas.importar.validar",
      hace: { envia: "ventas_cargadas.importar" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.importar",
    },
    {
      id: "ir-a-los-puntos-de-venta",
      texto: "ventas_cargadas.importar.ir_a_puntos",
      hace: { navega: "/ventas-cargadas/puntos-de-venta" },
      sinPermiso: "AUSENTE",
      permiso: "ventas_cargadas.ver",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "ventas_cargadas.importar.titulo": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.archivo": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.elegir": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.ver_vista_previa": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.validar": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.validada": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.importadas": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.con_problemas_no_se_importan": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.mismo_archivo": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.nuevas": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.ya_cargadas": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.con_problemas": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.no_se_modifica": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.punto_no_registrado": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.importe_invalido": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.fecha_invalida": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.moneda_distinta": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.documento_invalido": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.repetido_en_archivo": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.ver_restantes": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.descartar": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.ir_a_puntos": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.nada_nuevo": {
      usos: [USO, "pantalla del importador"],
      fuente: DE_LA_MAQUETA,
    },
    "ventas_cargadas.importar.error.formato": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.error.faltan": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.error.sobran": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.error.otro_cuit": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.error.no_se_pudo_leer": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.error.demasiado_grande": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.tipo_no_soportado": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.rango": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.signo": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.dato_invalido": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.fila_mal_formada": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.otra_sucursal": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.problema.cambiar_sucursal": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.importar.lote.no_se_pudo": {
      usos: [USO, "pantalla del importador"],
      fuente: DEL_INVENTARIO,
    },
    "ventas_cargadas.filtro.punto_de_venta": {
      usos: [USO, "título de cada punto de venta"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeVentasCargadas;

import type { FuenteDeTexto, UsosDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla del importador de ARCA de «Comprobantes de venta cargados» (CVC-7c; prefijo `ventas_cargadas.importar.`). Los veintitrés de la maqueta v14 llevan su fuente (DEC-CVC-012: filas f41, f42, f43 y f54) y
 * las claves «validar» y «validada» dicen así porque el catálogo rechaza todo nombre que contenga «firma» (`NOMBRE_DE_SECRETO`); los trece nuevos (los rechazos del archivo, los de una fila y el del lote) los aceptó el orquestador por delegación (fila 173, DEC-CVC-054; salen del brief PR-CVC-7 §15 y de la ficha 7c). «Tipo de comprobante no soportado» es un
 * texto fiscal: queda declarado y PENDIENTE de la aprobación del dueño (el PR de la pantalla no se marca listo hasta tenerla). Sin la marca «Diferencia con ARCA» por fila: hallazgo aparte.
 */
const ARCHIVO_DE_LA_PANTALLA =
  "apps/web/ui/plantillas/ventas-cargadas/textos-de-importar-comprobantes.ts";
const ARCHIVO_DE_LA_PAGINA = "apps/web/ui/plantillas/ventas-cargadas/textos-de-ventas-cargadas.ts";
const DE_LA_PANTALLA: UsosDeTexto = [
  { como: "FUNCION", archivo: ARCHIVO_DE_LA_PANTALLA, nombre: "textosDeImportarComprobantes" },
];
const DE_LA_MAQUETA: FuenteDeTexto = { decision: "DEC-CVC-012" };
const DEL_INVENTARIO: FuenteDeTexto = { decision: "DEC-CVC-054" };
export const TEXTOS_DE_VENTA_SIN_EMISION_IMPORTAR = {
  "ventas_cargadas.importar.titulo": {
    porDefecto: "Subir reporte descargado de ARCA",
    usos: [
      ...DE_LA_PANTALLA,
      { como: "FUNCION", archivo: ARCHIVO_DE_LA_PAGINA, nombre: "textosDeVentasCargadas" },
    ],
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.archivo": {
    porDefecto: "Reporte descargado de ARCA",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.elegir": {
    porDefecto: "Elegí el archivo",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.ver_vista_previa": {
    porDefecto: "Ver vista previa",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.validar": {
    porDefecto: "Confirmar importación",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.validada": {
    porDefecto: "Importación confirmada",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.importadas": {
    porDefecto: "Importadas",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.con_problemas_no_se_importan": {
    porDefecto: "Las que tienen problemas no se importan.",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.mismo_archivo": {
    porDefecto: "Subir el mismo archivo otra vez no duplica ni pisa lo ya completado.",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.nuevas": {
    porDefecto: "Nuevas",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.ya_cargadas": {
    porDefecto: "Ya cargadas",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.con_problemas": {
    porDefecto: "Con problemas",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.no_se_modifica": {
    porDefecto: "No se modifica lo que ya está cargado.",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.punto_no_registrado": {
    porDefecto: "Punto de venta no registrado",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.importe_invalido": {
    porDefecto: "Importe inválido",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.fecha_invalida": {
    porDefecto: "Fecha inválida",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.moneda_distinta": {
    porDefecto: "Moneda distinta de pesos",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.documento_invalido": {
    porDefecto: "Documento inválido",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.repetido_en_archivo": {
    porDefecto: "Número repetido en el archivo",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.ver_restantes": {
    porDefecto: "Ver las {n} restantes",
    marcadores: ["n"],
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.descartar": {
    porDefecto: "Descartar",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.ir_a_puntos": {
    porDefecto: "Ir a Puntos de venta",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.nada_nuevo": {
    porDefecto: "No hay nada nuevo para importar.",
    usos: DE_LA_PANTALLA,
    fuente: DE_LA_MAQUETA,
  },
  "ventas_cargadas.importar.error.formato": {
    porDefecto: "El archivo no tiene el formato esperado",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.error.faltan": {
    porDefecto: "Faltan las columnas {lista}",
    marcadores: ["lista"],
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.error.sobran": {
    porDefecto: "Sobran las columnas {lista}",
    marcadores: ["lista"],
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.error.otro_cuit": {
    porDefecto: "El archivo es de otro CUIT",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.error.no_se_pudo_leer": {
    porDefecto: "No se pudo leer el archivo",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.error.demasiado_grande": {
    porDefecto: "El archivo es demasiado grande",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.tipo_no_soportado": {
    porDefecto: "Tipo de comprobante no soportado",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.rango": {
    porDefecto: "Rango de números",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.signo": {
    porDefecto: "Signo no esperado en una nota",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.dato_invalido": {
    porDefecto: "Dato inválido",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.fila_mal_formada": {
    porDefecto: "Fila mal formada",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.otra_sucursal": {
    porDefecto: "Punto de venta de otra sucursal",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.problema.cambiar_sucursal": {
    porDefecto: "Cambiá a esa sucursal y volvé a subir el archivo.",
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
  "ventas_cargadas.importar.lote.no_se_pudo": {
    porDefecto:
      "No se pudo importar este punto de venta. Volvé a confirmar: lo ya importado no se repite.",
    largoMaximo: 120,
    usos: DE_LA_PANTALLA,
    fuente: DEL_INVENTARIO,
  },
} as const;

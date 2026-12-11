import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de la pantalla del importador de ARCA (CVC-7c) ya resueltos, como DATOS PLANOS (viajan a un componente de cliente). Los de la maqueta v14 son DEC-CVC-012 y los nuevos los aceptó el orquestador por delegación
 * (fila 173, DEC-CVC-054). Un código de máquina NUNCA se muestra crudo: `motivosDeFila` y `motivosDeArchivo` lo traducen y todo lo que no figura sale con el texto general de cada lado (nunca vacío ni el código).
 */
export type TextosDeImportarComprobantes = Readonly<{
  titulo: string;
  archivo: string;
  elegir: string;
  verVistaPrevia: string;
  confirmar: string;
  confirmada: string;
  importadas: string;
  nuevas: string;
  yaCargadas: string;
  conProblemas: string;
  conProblemasNoSeImportan: string;
  noSeModifica: string;
  nadaNuevo: string;
  mismoArchivo: string;
  descartar: string;
  irAPuntos: string;
  puntoDeVenta: string;
  puntoNoRegistrado: string;
  otraSucursal: string;
  cambiarSucursal: string;
  loteNoSePudo: string;
  /** Con el marcador `{n}` (se completa en pantalla). */
  verRestantes: string;
  /** Con el marcador `{lista}`. */
  faltan: string;
  /** Con el marcador `{lista}`. */
  sobran: string;
  /** El texto de cada código de un archivo rechazado entero; lo que no figura sale con `noSePudoLeer`. */
  motivosDeArchivo: Readonly<Record<string, string>>;
  noSePudoLeer: string;
  /** El texto de cada código de una fila con problema; lo que no figura sale con `datoInvalido`. */
  motivosDeFila: Readonly<Record<string, string>>;
  datoInvalido: string;
}>;

export function textosDeImportarComprobantes(): TextosDeImportarComprobantes {
  const formato = texto({}, "ventas_cargadas.importar.error.formato");
  const noSePudoLeer = texto({}, "ventas_cargadas.importar.error.no_se_pudo_leer");
  const demasiadoGrande = texto({}, "ventas_cargadas.importar.error.demasiado_grande");
  const moneda = texto({}, "ventas_cargadas.importar.moneda_distinta");
  const documento = texto({}, "ventas_cargadas.importar.documento_invalido");
  const datoInvalido = texto({}, "ventas_cargadas.importar.problema.dato_invalido");
  return {
    titulo: texto({}, "ventas_cargadas.importar.titulo"),
    archivo: texto({}, "ventas_cargadas.importar.archivo"),
    elegir: texto({}, "ventas_cargadas.importar.elegir"),
    verVistaPrevia: texto({}, "ventas_cargadas.importar.ver_vista_previa"),
    confirmar: texto({}, "ventas_cargadas.importar.validar"),
    confirmada: texto({}, "ventas_cargadas.importar.validada"),
    importadas: texto({}, "ventas_cargadas.importar.importadas"),
    nuevas: texto({}, "ventas_cargadas.importar.nuevas"),
    yaCargadas: texto({}, "ventas_cargadas.importar.ya_cargadas"),
    conProblemas: texto({}, "ventas_cargadas.importar.con_problemas"),
    conProblemasNoSeImportan: texto({}, "ventas_cargadas.importar.con_problemas_no_se_importan"),
    noSeModifica: texto({}, "ventas_cargadas.importar.no_se_modifica"),
    nadaNuevo: texto({}, "ventas_cargadas.importar.nada_nuevo"),
    mismoArchivo: texto({}, "ventas_cargadas.importar.mismo_archivo"),
    descartar: texto({}, "ventas_cargadas.importar.descartar"),
    irAPuntos: texto({}, "ventas_cargadas.importar.ir_a_puntos"),
    puntoDeVenta: texto({}, "ventas_cargadas.filtro.punto_de_venta"),
    puntoNoRegistrado: texto({}, "ventas_cargadas.importar.punto_no_registrado"),
    otraSucursal: texto({}, "ventas_cargadas.importar.problema.otra_sucursal"),
    cambiarSucursal: texto({}, "ventas_cargadas.importar.problema.cambiar_sucursal"),
    loteNoSePudo: texto({}, "ventas_cargadas.importar.lote.no_se_pudo"),
    verRestantes: texto({}, "ventas_cargadas.importar.ver_restantes"),
    faltan: texto({}, "ventas_cargadas.importar.error.faltan"),
    sobran: texto({}, "ventas_cargadas.importar.error.sobran"),
    motivosDeArchivo: {
      TITULO_ILEGIBLE: formato,
      SIN_ENCABEZADO: formato,
      ENCABEZADO_NO_COINCIDE: formato,
      ARCHIVO_DE_OTRO_CUIT: texto({}, "ventas_cargadas.importar.error.otro_cuit"),
      ARCHIVO_VACIO: noSePudoLeer,
      TEXTO_ILEGIBLE: noSePudoLeer,
      CSV_MAL_FORMADO: noSePudoLeer,
      CELDA_DEMASIADO_LARGA: noSePudoLeer,
      ARCHIVO_DEMASIADO_GRANDE: demasiadoGrande,
      FILAS_DE_MAS: demasiadoGrande,
    },
    noSePudoLeer,
    motivosDeFila: {
      TIPO_NO_SOPORTADO: texto({}, "ventas_cargadas.importar.problema.tipo_no_soportado"),
      FECHA_INVALIDA: texto({}, "ventas_cargadas.importar.fecha_invalida"),
      IMPORTE_INVALIDO: texto({}, "ventas_cargadas.importar.importe_invalido"),
      MONEDA_DISTINTA_DE_PESOS: moneda,
      TIPO_DE_CAMBIO_INVALIDO: moneda,
      DOCUMENTO_INVALIDO: documento,
      DOCUMENTO_NO_SOPORTADO: documento,
      REPETIDA_EN_EL_ARCHIVO: texto({}, "ventas_cargadas.importar.repetido_en_archivo"),
      RANGO_DE_NUMEROS: texto({}, "ventas_cargadas.importar.problema.rango"),
      SIGNO_NO_ESPERADO: texto({}, "ventas_cargadas.importar.problema.signo"),
      PUNTO_DE_VENTA_INVALIDO: datoInvalido,
      NUMERO_INVALIDO: datoInvalido,
      CAE_INVALIDO: datoInvalido,
      DENOMINACION_INVALIDA: datoInvalido,
      FILA_MAL_FORMADA: texto({}, "ventas_cargadas.importar.problema.fila_mal_formada"),
    },
    datoInvalido,
  };
}

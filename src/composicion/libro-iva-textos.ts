import type { AlicuotaDelLibro, LibroIvaCompras } from "../modulos/compras/publico";
import { texto } from "../capacidades/vocabulario/vocabulario";

/**
 * Los textos del Libro IVA Compras (pantalla y archivo) sacados del catálogo de textos aprobados: ninguno se escribe a mano. Casi todos reutilizan claves que ya existían (DEC-COM-071); solo «Libro IVA Compras» y
 * «Crédito fiscal computable» son nuevos. La alícuota sale con coma decimal («10,5»), como en el comprobante.
 */

const t = (clave: Parameters<typeof texto>[1], valores?: Record<string, string>): string =>
  texto({}, clave, valores);

export const COLUMNAS_FIJAS_DEL_LIBRO = [
  "fecha",
  "anulacion",
  "tipo",
  "letra",
  "punto_de_venta",
  "numero",
  "cuit",
  "proveedor",
  "neto_gravado",
  "no_gravado",
  "exento",
  "iva",
  "total",
  "credito_fiscal_computable",
  "motivo",
] as const;
export type ColumnaFijaDelLibro = (typeof COLUMNAS_FIJAS_DEL_LIBRO)[number];

export const tituloDelLibroIva = (): string => t("compras.libro_iva.titulo");

const ALICUOTA_CON_COMA = (alicuota: AlicuotaDelLibro): string => alicuota.replace(".", ",");

export function encabezadosDelLibroIva(): Readonly<Record<ColumnaFijaDelLibro, string>> {
  return {
    fecha: t("compras.exportacion.cabecera.fecha_del_comprobante"),
    anulacion: t("caja.movimiento.anulacion"),
    tipo: t("compras.factura.tipo"),
    letra: t("fiscal.pantalla.listado_rotulo_letra"),
    punto_de_venta: t("fiscal.pantalla.rotulo_punto_de_venta"),
    numero: t("compras.recepcion.numero"),
    cuit: t("compras.ficha.cuit"),
    proveedor: t("compras.compra.proveedor"),
    neto_gravado: t("compras.exportacion.cabecera.neto_gravado"),
    no_gravado: t("compras.exportacion.cabecera.no_gravado"),
    exento: t("compras.exportacion.cabecera.exento"),
    iva: t("compras.exportacion.cabecera.iva"),
    total: t("fiscal.pantalla.rotulo_total"),
    credito_fiscal_computable: t("compras.libro_iva.credito_fiscal_computable"),
    motivo: t("stock.accion.motivo"),
  };
}

export const encabezadoDelNetoPorAlicuota = (alicuota: AlicuotaDelLibro): string =>
  t("fiscal.pantalla.imprimir_neto_gravado", { alicuota: ALICUOTA_CON_COMA(alicuota) });
export const encabezadoDelIvaPorAlicuota = (alicuota: AlicuotaDelLibro): string =>
  t("fiscal.pantalla.renglon_iva", { alicuota: ALICUOTA_CON_COMA(alicuota) });

const CLAVE_DEL_TRIBUTO = {
  PERCEPCION_IVA: "compras.factura.percepcion_iva",
  PERCEPCION_OTROS_NACIONALES: "compras.factura.percepcion_otros_nacionales",
  PERCEPCION_INGRESOS_BRUTOS: "compras.factura.percepcion_ingresos_brutos",
  PERCEPCION_MUNICIPAL: "compras.factura.percepcion_municipal",
  IMPUESTO_INTERNO: "compras.factura.impuesto_interno",
  OTRO_TRIBUTO: "compras.factura.otro_tributo",
} as const satisfies Readonly<Record<LibroIvaCompras["tributos"][number], string>>;

/** El encabezado de la columna de un tributo: el mismo rótulo con el que se cargó. */
export const encabezadoDelTributo = (tipo: LibroIvaCompras["tributos"][number]): string =>
  t(CLAVE_DEL_TRIBUTO[tipo]);

/** El aviso de lo que quedó en «Otro tributo» en el período (dueño 23/12/2026, DEC-COM-233); `null` sin nada: no se muestra. Singular y plural son claves distintas. */
export const avisoDeOtroTributo = (cantidad: number): string | null =>
  cantidad === 0
    ? null
    : cantidad === 1
      ? t("compras.libro_iva.aviso_otro_tributo_uno")
      : t("compras.libro_iva.aviso_otro_tributo", { cantidad: String(cantidad) });

export const rotuloDeLosTotales = (): string => t("fiscal.pantalla.rotulo_total");

/** El valor de la columna «Tipo» (la clase del comprobante) y el de la marca «Anulación». */
export const textoDeLaClase = (clase: "FACTURA" | "NOTA_DE_DEBITO" | "NOTA_DE_CREDITO"): string =>
  clase === "FACTURA"
    ? t("fiscal.pantalla.tipo_factura")
    : clase === "NOTA_DE_DEBITO"
      ? t("fiscal.pantalla.tipo_nota_de_debito")
      : t("fiscal.pantalla.tipo_nota_de_credito");
export const marcaDeAnulacion = (): string => t("caja.movimiento.anulacion");
export const marcaDeConfirmacion = (): string => t("compras.libro_iva.marca_de_alta_posterior");

/** El nombre del archivo: el título, el período y la fecha de descarga, todo de datos ya validados o del reloj del servidor (nada escrito por la persona). */
export const nombreDelArchivoDelLibroIva = (
  desde: string,
  hasta: string,
  descargadoEl: string,
): string => `${tituloDelLibroIva().replaceAll(" ", "_")}_${desde}_${hasta}_${descargadoEl}.xlsx`;

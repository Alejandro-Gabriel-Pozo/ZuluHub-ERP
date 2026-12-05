import { texto } from "../capacidades/vocabulario/vocabulario";

/**
 * Los textos del informe «Gasto por rubro y sucursal» (pantalla y archivo) sacados del catálogo de textos aprobados: ninguno se escribe a mano. Los seis propios (título, «Compras», «Caja», «Sin rubro»,
 * «Salidas con factura» y la nota del IVA) los aprobó el dueño el 04/12/2026 (DEC-COM-101); el resto reutiliza claves que ya existían.
 */

const t = (clave: Parameters<typeof texto>[1]): string => texto({}, clave);

export const tituloDelGastoPorRubro = (): string => t("compras.gasto_por_rubro.titulo");
export const tituloDeLasSalidasConFactura = (): string =>
  t("compras.gasto_por_rubro.salidas_con_factura");
/** La nota fiscal que se ve SIEMPRE que el informe suma Compras y Caja (pantalla y archivo): evita leer mal la suma. */
export const notaDelIva = (): string => t("compras.gasto_por_rubro.nota_sin_iva");
export const rotuloSinRubro = (): string => t("compras.gasto_por_rubro.sin_rubro");
export const rotuloSinSucursal = (): string => t("compras.gasto.sin_sucursal");
export const rotuloDeLosTotales = (): string => t("fiscal.pantalla.rotulo_total");

export const encabezadosDelGastoPorRubro = () => ({
  periodo: t("compras.gasto.periodo"),
  rubro: t("compras.gasto.rubro"),
  sucursal: t("sucursal.etiqueta"),
  compras: t("compras.gasto_por_rubro.columna_compras"),
  caja: t("compras.gasto_por_rubro.columna_caja"),
  total: t("fiscal.pantalla.rotulo_total"),
});

export const encabezadosDeLasSalidasConFactura = () => ({
  periodo: t("compras.gasto.periodo"),
  rubro: t("compras.gasto.rubro"),
  sucursal: t("sucursal.etiqueta"),
  importe: t("ventas.cobro.importe"),
});

/** El nombre del archivo: el título, el período y la fecha de descarga, todo de datos ya validados o del reloj del servidor (nada escrito por la persona). */
export const nombreDelArchivoDelGastoPorRubro = (
  desde: string,
  hasta: string,
  descargadoEl: string,
): string =>
  `${tituloDelGastoPorRubro().replaceAll(" ", "_")}_${desde}_${hasta}_${descargadoEl}.xlsx`;

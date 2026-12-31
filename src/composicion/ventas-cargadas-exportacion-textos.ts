import { texto } from "../capacidades/vocabulario/vocabulario";
import type { ComprobanteDeLaLista } from "../modulos/venta_sin_emision/publico";
import {
  celdaDeFecha,
  celdaDeTexto,
  celdaDecimal,
  type Celda,
  type HojaDePlanilla,
} from "../primitivas/planilla/celda";

/**
 * Los textos del archivo de los comprobantes cargados (CVC-5): ninguno se escribe a mano, todos salen del catálogo de textos ya aprobados. Las columnas son las que muestra la lista de la pantalla (fecha,
 * tipo, punto de venta, número, cliente, documento, importe, estado y motivo de la anulación), con los mismos rótulos; el tipo lleva el nombre que ya usa la lista (nueve tipos de Facturación y los tres del
 * importador, DEC-CVC-039). Un tipo sin nombre sale con su código estable, nunca con un texto inventado; un comprobante pendiente de completar no tiene texto de estado aprobado y sale con el estado vacío
 * (igual que en la lista). El nombre de la hoja y del archivo salen del título del módulo.
 * Previene: un encabezado o un valor escrito a mano que nadie aprobó. Chequeo: `ventas-cargadas-exportacion-textos.test.ts`.
 */

const t = (clave: Parameters<typeof texto>[1], valores?: Parameters<typeof texto>[2]): string =>
  texto({}, clave, valores);

const NOMBRE_DE_LOS_TRES_NUEVOS: Readonly<Record<string, Parameters<typeof texto>[1]>> = {
  TIQUE_FACTURA_A: "ventas_cargadas.tipo.tique_factura_a",
  TIQUE: "ventas_cargadas.tipo.tique",
  FACTURA_T: "ventas_cargadas.tipo.factura_t",
};
const CLASE_DE_LOS_NUEVE: Readonly<Record<string, Parameters<typeof texto>[1]>> = {
  FACTURA: "fiscal.pantalla.tipo_factura",
  NOTA_CREDITO: "fiscal.pantalla.tipo_nota_de_credito",
  NOTA_DEBITO: "fiscal.pantalla.tipo_nota_de_debito",
};
const LETRAS = ["A", "B", "C"] as const;

/** «Factura A», «Nota de crédito B», «Tique», «Factura T»; el código mismo si el tipo no tiene nombre aprobado. */
export function nombreDelTipoParaElArchivo(tipo: string): string {
  const nuevo = NOMBRE_DE_LOS_TRES_NUEVOS[tipo];
  if (nuevo !== undefined) return t(nuevo);
  const m = /^(FACTURA|NOTA_CREDITO|NOTA_DEBITO)_([ABC])$/.exec(tipo);
  const clase = m?.[1] === undefined ? undefined : CLASE_DE_LOS_NUEVE[m[1]];
  const letra = LETRAS.find((l) => l === m?.[2]);
  if (clase === undefined || letra === undefined) return tipo;
  return t("fiscal.pantalla.comprobante_sin_numero", { tipo: t(clase), letra });
}

export const encabezadosDeLaExportacionDeComprobantes = (): readonly string[] => [
  t("fiscal.pantalla.rotulo_fecha"),
  t("caja.campo.tipo"),
  t("fiscal.pantalla.rotulo_punto_de_venta"),
  t("ventas_cargadas.carga.numero"),
  t("fiscal.pantalla.rotulo_cliente"),
  t("fiscal.pantalla.listado_rotulo_documento"),
  t("ventas_cargadas.carga.importe"),
  t("fiscal.pantalla.listado_rotulo_estado"),
  t("ventas_cargadas.anular.motivo"),
];

/** El nombre de la hoja: el título del módulo. */
export const nombreDeLaHojaDeComprobantes = (): string => t("roles.modulo.venta_sin_emision");

/** El estado como lo dice la lista; el pendiente de completar no tiene texto aprobado (vacío). */
export function estadoDeUnComprobanteCargado(estado: string): string | null {
  if (estado === "ANULADO") return t("caja.estado.anulado");
  return estado === "REGISTRADO" ? t("ventas_cargadas.estado.cargado") : null;
}

/** Punto de venta en cinco dígitos y número en ocho, como TEXTO con ceros (no se leen como número). */
export const conCeros = (n: number, largo: number): string => String(n).padStart(largo, "0");

export function filaDeLaExportacion(f: ComprobanteDeLaLista): readonly Celda[] {
  return [
    celdaDeFecha(f.fecha),
    celdaDeTexto(nombreDelTipoParaElArchivo(f.tipo)),
    celdaDeTexto(conCeros(f.puntoNumero, 5)),
    celdaDeTexto(conCeros(f.numero, 8)),
    celdaDeTexto(f.receptorNombre ?? f.receptorDocumento ?? t("fiscal.pantalla.consumidor_final")),
    celdaDeTexto(f.receptorDocumento),
    celdaDecimal(f.importe, 2),
    celdaDeTexto(estadoDeUnComprobanteCargado(f.estado)),
    celdaDeTexto(f.estado === "ANULADO" ? f.motivoDeAnulacion : null),
  ];
}

export const hojaDeLaExportacionDeComprobantes = (
  filas: readonly ComprobanteDeLaLista[],
): HojaDePlanilla => ({
  nombre: nombreDeLaHojaDeComprobantes(),
  encabezados: encabezadosDeLaExportacionDeComprobantes(),
  filas: filas.map(filaDeLaExportacion),
});

/** `comprobantes-de-venta-cargados_AAAA-MM-DD_AAAA-MM-DD.xlsx` o `.csv`: sale del título del módulo y de las dos fechas ya validadas; nada que escriba el cliente va en el nombre. */
export const nombreDelArchivoDeComprobantes = (
  desde: string,
  hasta: string,
  formato: "xlsx" | "csv",
): string =>
  `${nombreDeLaHojaDeComprobantes().toLowerCase().replaceAll(" ", "-")}_${desde}_${hasta}.${formato}`;

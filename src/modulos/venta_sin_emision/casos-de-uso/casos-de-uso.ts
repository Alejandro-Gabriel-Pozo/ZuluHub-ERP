import { armarAnularComprobante } from "./anular-comprobante";
import { armarCargarComprobante } from "./cargar-comprobante";
import { armarCompletarComprobante } from "./completar-comprobante";
import { armarCorregirComprobante } from "./corregir-comprobante";
import { armarDesvincularCobro } from "./desvincular-cobro";
import { armarExportarComprobantes } from "./exportar-comprobantes";
import { armarImportarComprobantes } from "./importar-comprobantes";
import { armarVincularCobros } from "./vincular-cobros";
import { armarCrearConcepto, armarDesactivarConcepto } from "./conceptos";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import type { DECLARACIONES } from "./declaraciones";
import {
  armarAltaDePuntoDeVentaExterno,
  armarCorregirNumeroInicialDelPunto,
  armarDesactivarPuntoDeVentaExterno,
  armarReactivarPuntoDeVentaExterno,
} from "./puntos-de-venta";

/**
 * Los casos de uso de puntos de venta externos, conceptos y comprobantes de «Comprobantes de venta cargados», listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE
 * los que declara `DECLARACIONES` (qué acción exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeVentaSinEmision(dependencias: DependenciasDeVentaSinEmision) {
  return {
    crearConceptoDeVentaCargada: armarCrearConcepto(dependencias),
    desactivarConceptoDeVentaCargada: armarDesactivarConcepto(dependencias),
    altaDePuntoDeVentaExterno: armarAltaDePuntoDeVentaExterno(dependencias),
    desactivarPuntoDeVentaExterno: armarDesactivarPuntoDeVentaExterno(dependencias),
    reactivarPuntoDeVentaExterno: armarReactivarPuntoDeVentaExterno(dependencias),
    corregirNumeroInicialDelPunto: armarCorregirNumeroInicialDelPunto(dependencias),
    cargarComprobante: armarCargarComprobante(dependencias),
    completarComprobante: armarCompletarComprobante(dependencias),
    anularComprobante: armarAnularComprobante(dependencias),
    corregirComprobante: armarCorregirComprobante(dependencias),
    vincularCobrosAlComprobante: armarVincularCobros(dependencias),
    desvincularCobroDelComprobante: armarDesvincularCobro(dependencias),
    exportarComprobantesCargados: armarExportarComprobantes(dependencias),
    ...armarImportarComprobantes(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeVentaSinEmision = ReturnType<typeof crearCasosDeUsoDeVentaSinEmision>;

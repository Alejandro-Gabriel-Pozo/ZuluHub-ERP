import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { nombreDe } from "../facturacion/modelo-del-detalle";

/**
 * El modelo de vista de las pantallas de «Comprobantes de venta cargados» (CVC-3a-2). Puro: sin React ni servidor. No decide quién puede mirar, crear ni desactivar (el servidor rechaza) ni qué número,
 * nombre o alícuota valen (lo deciden las primitivas dentro del caso de uso): solo dice qué se dibuja y qué se ofrece.
 */

/** Lo que la persona puede hacer HOY según el servidor (`ofertas-de-venta_sin_emision.ts`): mirar es de los tres roles; escribir, solo de quien administra. Todo apagado si no se pudieron leer los permisos. */
export type OfertasDeVentasCargadas = Readonly<{
  ver: boolean;
  /** `ventas_cargadas.cargar`: ofrece el botón «Cargar comprobante» (los tres roles; el operador, en su sucursal). */
  cargar: boolean;
  /** `ventas_cargadas.corregir` (gerente y administrador): ofrece «Corregir» en el detalle de una factura que no está anulada. */
  corregir: boolean;
  /** `ventas_cargadas.anular` (gerente y administrador): ofrece «Anular» en el detalle de un comprobante que no está anulado. */
  anular: boolean;
  vincularCobros: boolean;
  administrarPuntos: boolean;
  administrarConceptos: boolean;
  /** `ventas_cargadas.importar` (gerente y administrador): ofrece «Subir reporte descargado de ARCA» (CVC-7c). */
  importar: boolean;
  /** `ventas_cargadas.exportar` (gerente y administrador): ofrece «Exportar» (CVC-5-2), con el período y la sucursal que la lista ya tiene aplicados. */
  exportar: boolean;
}>;

/** Los cuatro tipos con número inicial que muestra la maqueta v14 (Factura A y B, Nota de crédito A y Nota de débito A): los demás no se ofrecen en pantalla (la ficha CVC-3a-2, §2). */
export const TIPOS_CON_NUMERO_INICIAL = [
  "FACTURA_A",
  "FACTURA_B",
  "NOTA_CREDITO_A",
  "NOTA_DEBITO_A",
] as const;
export type TipoConNumeroInicial = (typeof TIPOS_CON_NUMERO_INICIAL)[number];

/** Las seis alícuotas que ofrece un concepto (dueño, 12/11/2026; las mismas del producto), en el orden de la maqueta, cada una con la clave de su texto. */
export const ALICUOTAS_DE_UN_CONCEPTO = [
  ["21", "catalogo.alicuota.21"],
  ["10.5", "catalogo.alicuota.10_5"],
  ["27", "catalogo.alicuota.27"],
  ["5", "catalogo.alicuota.5"],
  ["2.5", "catalogo.alicuota.2_5"],
  ["0", "catalogo.alicuota.0"],
] as const satisfies readonly (readonly [string, ClaveDeTexto])[];

export type OpcionDelPanel = Readonly<{
  clave: "puntos" | "conceptos";
  href: string;
  etiqueta: string;
}>;

export type TextosDeVentasCargadas = Readonly<{
  /** El título de la página («Comprobantes de venta cargados»). */
  titulo: string;
  administrar: string;
  /** El botón «Cargar comprobante» de la lista (CVC-3c-2). */
  cargar: string;
  importar: string;
  /** El botón «Exportar» de la lista (el mismo texto ya aprobado de la exportación de compras). */
  exportar: string;
  cerrar: string;
  /** La opción vacía de los desplegables («Elegí una opción»). */
  elegir: string;
  puntosTitulo: string;
  altaTitulo: string;
  numeroDelPunto: string;
  emisor: string;
  sucursal: string;
  unaSolaSucursal: string;
  guardar: string;
  activo: string;
  desactivado: string;
  desactivar: string;
  conceptosTitulo: string;
  conceptoNuevo: string;
  conceptosDeLaEmpresa: string;
  alicuotaPorDefecto: string;
  vacioDeConceptos: string;
  /** El rótulo «Número inicial · Factura A» de cada tipo ofrecido. */
  numeroInicialDe: Readonly<Record<TipoConNumeroInicial, string>>;
  /** El nombre de cada alícuota ofrecida («10,5 %»), por su valor. */
  alicuotas: Readonly<Record<string, string>>;
  /** «Alícuota por defecto 10,5 %» de cada alícuota ofrecida, por su valor (un registro y no una función: los textos viajan a componentes de cliente). Una alícuota que la pantalla no sabe nombrar no figura: no se arma un texto. */
  alicuotaEnLista: Readonly<Record<string, string>>;
}>;

/** Las opciones del panel de «Administrar»: «Puntos de venta externos» y «Conceptos», cada una a su pantalla. Sin `ver` no hay ninguna (todo nace cerrado). */
export function opcionesDelPanel(
  ofertas: OfertasDeVentasCargadas,
  textos: Pick<TextosDeVentasCargadas, "puntosTitulo" | "conceptosTitulo">,
  rutas: Readonly<{ puntos: string; conceptos: string }>,
): readonly OpcionDelPanel[] {
  if (!ofertas.ver) return [];
  return [
    { clave: "puntos", href: rutas.puntos, etiqueta: textos.puntosTitulo },
    { clave: "conceptos", href: rutas.conceptos, etiqueta: textos.conceptosTitulo },
  ];
}

/** El botón «Administrar» solo se dibuja con `ver` (y los permisos leídos): sin ella, nada. */
export const seOfreceAdministrar = (ofertas: OfertasDeVentasCargadas): boolean => ofertas.ver;

/** El nombre de un tipo con número inicial («Factura A»), el mismo que arma Facturación; un tipo que la pantalla no ofrece no tiene nombre (`null`) y no se dibuja. */
export function nombreDelTipo(tipo: string): string | null {
  return (TIPOS_CON_NUMERO_INICIAL as readonly string[]).includes(tipo)
    ? nombreDe({}, tipo as TipoConNumeroInicial, null)
    : null;
}

export type PuntoDeLaLista = Readonly<{
  id: string;
  numero: number;
  emisorId: string;
  sucursalId: string;
  activo: boolean;
  version: number;
  numerosIniciales: readonly Readonly<{ tipo: string; numero: number }>[];
}>;
export type ConceptoDeLaLista = Readonly<{
  id: string;
  nombre: string;
  alicuotaPorDefecto: string;
  activo: boolean;
  version: number;
}>;
export type EmisorParaElAlta = Readonly<{ id: string; cuit: string; esPrincipal: boolean }>;
export type SucursalParaElAlta = Readonly<{ id: string; nombre: string }>;

/** Los puntos a dibujar: los activos primero y los desactivados al final, cada grupo por número. */
export function puntosEnOrdenDeLista(puntos: readonly PuntoDeLaLista[]): readonly PuntoDeLaLista[] {
  const porNumero = (a: PuntoDeLaLista, b: PuntoDeLaLista): number => a.numero - b.numero;
  return [
    ...puntos.filter((p) => p.activo).sort(porNumero),
    ...puntos.filter((p) => !p.activo).sort(porNumero),
  ];
}

/** Los conceptos a dibujar: los activos primero y los desactivados al final, cada grupo en el orden por nombre que trae el servidor. */
export function conceptosEnOrdenDeLista(
  conceptos: readonly ConceptoDeLaLista[],
): readonly ConceptoDeLaLista[] {
  return [...conceptos.filter((c) => c.activo), ...conceptos.filter((c) => !c.activo)];
}

/** Con el nombre vacío o en blanco no se ofrece guardar el concepto (la validez la decide el servidor). */
export const sePuedeGuardarElConcepto = (nombre: string): boolean => nombre.trim() !== "";

/** Con el número del punto o la sucursal sin completar no se ofrece guardar el alta (la validez la decide el servidor). */
export const sePuedeGuardarElPunto = (numero: string, sucursalId: string): boolean =>
  numero.trim() !== "" && sucursalId !== "";

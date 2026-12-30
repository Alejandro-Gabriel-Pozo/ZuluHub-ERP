import {
  formatearCantidad,
  formatearFecha,
  formatearImporte,
} from "../../../patrones/formato-fiscal";
import { anotacionEnDolares } from "../anotacion-en-dolares";
import {
  paginaSiguienteDe,
  type EnlaceDePaginaSiguiente,
} from "../../../patrones/paginacion-por-cursor";
import { nombreDeLaFacturaDeLaEmpresa } from "../facturas/modelo-de-facturas";
import type { TextosDeNuevaCompra } from "../nueva/textos-de-nueva-compra";
import { direccionDeLaListaDeGastos, rutaDelGasto } from "../rutas-de-compras";
import type { TextosDeGastos } from "./textos-de-gastos";

/**
 * El modelo de vista de «Gastos» (Compras GS-2): cada fila de la lista y la ficha de un gasto. Puro: sin React ni servidor. Lo que llega es lo que entrega el servidor (`gastos-web.ts`): importes y porcentajes como
 * texto decimal, fechas de negocio `AAAA-MM-DD`. El modelo NO calcula nada (ni el reparto por sucursal ni los totales): muestra lo que devolvió el servidor. Todo dato ausente es «—», nunca cero; sin `costos.ver` no
 * llega ningún importe (`null`) y no se muestra ninguno.
 */

export type EstadoDelGasto = "A_PAGAR" | "ANULADO";

export type ListaDeGastosParaLaPantalla = Readonly<{
  gastos: readonly Readonly<{
    comprobanteId: string;
    proveedor: string | null;
    tipo: string | null;
    puntoDeVenta: number | null;
    numero: number | null;
    fechaNegocio: string;
    periodo: string | null;
    rubros: readonly string[];
    totalSegunFactura: string | null;
    estado: EstadoDelGasto;
  }>[];
  siguiente: string | null;
}>;

export type FichaDeGastoParaLaPantalla = Readonly<{
  comprobanteId: string;
  proveedor: string | null;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  fechaDelComprobante: string | null;
  fechaDeVencimientoDePago: string | null;
  periodo: string | null;
  enDolares?: Readonly<{ totalOriginal: string; cotizacion: string }> | null | undefined;
  periodoDelGasto?: string | null | undefined;
  estado: EstadoDelGasto;
  /** El motivo de la anulación; `null` si no está anulado. */
  motivoDeAnulacion: string | null;
  renglones: readonly Readonly<{
    numero: number;
    rubro: string;
    alicuota: string | null;
    netoDeLinea: string | null;
    ivaDeLinea: string | null;
  }>[];
  /** La imputación VIGENTE (la del último ajuste, o la original). */
  imputaciones: readonly Readonly<{
    sucursalId: string | null;
    porcentaje: string;
    importe: string | null;
  }>[];
  /** El número del ajuste cuya imputación rige (0 = la original). */
  ajusteVigente: number;
  /** La imputación original (número 0) y cada ajuste con quién (el correo), cuándo y por qué. */
  historial: readonly Readonly<{
    numero: number;
    motivo: string | null;
    registradoPor: string | null;
    registradoEn: string | null;
    imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  }>[];
  totales: Readonly<{ totalCalculado: string; totalSegunFactura: string }> | null;
}>;

export type SucursalConNombre = Readonly<{ id: string; nombre: string }>;

const SIN_DATO = "—";

export const textoDelEstadoDelGasto = (estado: EstadoDelGasto, textos: TextosDeGastos): string =>
  estado === "ANULADO" ? textos.anulado : textos.aPagar;

/** El período `AAAA-MM-01` se muestra como `MM/AAAA`; sin período, «—». */
export const periodoParaMostrar = (periodo: string | null): string =>
  periodo === null ? SIN_DATO : `${periodo.slice(5, 7)}/${periodo.slice(0, 4)}`;

type FilaArmada = Readonly<{
  id: string;
  href: string;
  /** «Factura A 00004-00005678 · Distribuidora Central». */
  titulo: string;
  /** El estado, el rubro, el período y el total: «A pagar · Electricidad · 10/2026 · $ 12.100,00». */
  segunda: string;
  nombreAccesible: string;
}>;

export type ListaDeGastosArmada = Readonly<{
  filas: readonly FilaArmada[];
  vacio: string | null;
  paginaSiguiente: EnlaceDePaginaSiguiente;
}>;

export function armarLaListaDeGastos(
  lista: ListaDeGastosParaLaPantalla,
  textos: TextosDeGastos,
): ListaDeGastosArmada {
  const filas = lista.gastos.map((g): FilaArmada => {
    const titulo = `${nombreDeLaFacturaDeLaEmpresa(g)} · ${g.proveedor ?? SIN_DATO}`;
    const segunda = [
      textoDelEstadoDelGasto(g.estado, textos),
      g.rubros.length === 0 ? SIN_DATO : g.rubros.join(", "),
      periodoParaMostrar(g.periodo),
      formatearFecha(g.fechaNegocio),
      ...(g.totalSegunFactura === null ? [] : [formatearImporte(g.totalSegunFactura)]),
    ].join(" · ");
    return {
      id: g.comprobanteId,
      href: rutaDelGasto(g.comprobanteId),
      titulo,
      segunda,
      nombreAccesible: [titulo, segunda].join(", "),
    };
  });
  return {
    filas,
    vacio: filas.length === 0 ? textos.sinResultados : null,
    paginaSiguiente: paginaSiguienteDe(
      lista.siguiente,
      textos.paginaSiguiente,
      direccionDeLaListaDeGastos,
    ),
  };
}

export type FichaDeGastoArmada = Readonly<{
  titulo: string;
  estado: string;
  proveedor: string;
  fechas: readonly string[];
  periodo: string;
  /** El total en dólares con su cotización y el período del gasto, si se anotaron. */
  anotaciones: readonly string[];
  renglones: readonly Readonly<{ id: number; rubro: string; detalle: string }>[];
  imputaciones: readonly Readonly<{ id: string; sucursal: string; detalle: string }>[];
  totalSegunFactura: string | null;
  /** El motivo de la anulación (un gasto anulado); `null` si no lo está. */
  motivoDeAnulacion: string | null;
  /** El historial de imputación: la original y cada ajuste, del primero al último. Con un solo renglón (nunca se ajustó) no se muestra. */
  historial: readonly Readonly<{
    id: number;
    /** «correo · 04/12/2026 · motivo» de un ajuste; vacío en la original. */
    encabezado: string;
    imputaciones: readonly Readonly<{ id: string; sucursal: string; detalle: string }>[];
  }>[];
}>;

/** La ficha lista para dibujar; una sucursal que quien mira no tiene entre las suyas se muestra «—» y «sin sucursal» con su etiqueta. */
export function armarLaFichaDelGasto(
  ficha: FichaDeGastoParaLaPantalla,
  sucursales: readonly SucursalConNombre[],
  textos: TextosDeGastos,
  deLaFactura: TextosDeNuevaCompra,
): FichaDeGastoArmada {
  const nombreDeLaSucursal = (id: string | null): string =>
    id === null ? textos.sinSucursal : (sucursales.find((s) => s.id === id)?.nombre ?? SIN_DATO);
  return {
    titulo: nombreDeLaFacturaDeLaEmpresa(ficha),
    estado: textoDelEstadoDelGasto(ficha.estado, textos),
    proveedor: ficha.proveedor ?? SIN_DATO,
    fechas: [ficha.fechaDelComprobante, ficha.fechaDeVencimientoDePago].flatMap((f) =>
      f === null ? [] : [formatearFecha(f)],
    ),
    periodo: periodoParaMostrar(ficha.periodo),
    anotaciones: [
      anotacionEnDolares(ficha.enDolares ?? null, deLaFactura),
      ficha.periodoDelGasto
        ? `${textos.periodoDelGasto}: ${periodoParaMostrar(ficha.periodoDelGasto)}`
        : null,
    ].filter((x): x is string => x !== null),
    renglones: ficha.renglones.map((r) => ({
      id: r.numero,
      rubro: r.rubro,
      detalle: [
        r.alicuota === null
          ? null
          : `${deLaFactura.iva} ${deLaFactura.alicuotas[r.alicuota] ?? r.alicuota}`,
        r.netoDeLinea === null
          ? null
          : `${deLaFactura.netoDeLaLinea}: ${formatearImporte(r.netoDeLinea)}`,
        r.ivaDeLinea === null ? null : `${deLaFactura.iva}: ${formatearImporte(r.ivaDeLinea)}`,
      ]
        .flatMap((v) => (v === null ? [] : [v]))
        .join(" · "),
    })),
    imputaciones: ficha.imputaciones.map((i) => ({
      id: i.sucursalId ?? "sin-sucursal",
      sucursal: nombreDeLaSucursal(i.sucursalId),
      detalle: [
        `${formatearCantidad(i.porcentaje)} %`,
        ...(i.importe === null ? [] : [formatearImporte(i.importe)]),
      ].join(" · "),
    })),
    totalSegunFactura:
      ficha.totales === null ? null : formatearImporte(ficha.totales.totalSegunFactura),
    motivoDeAnulacion: ficha.estado === "ANULADO" ? ficha.motivoDeAnulacion : null,
    historial: ficha.historial.map((h) => ({
      id: h.numero,
      encabezado: [
        h.registradoPor,
        h.registradoEn === null ? null : formatearFecha(h.registradoEn.slice(0, 10)),
        h.motivo,
      ]
        .flatMap((v) => (v === null ? [] : [v]))
        .join(" · "),
      imputaciones: h.imputaciones.map((i) => ({
        id: i.sucursalId ?? "sin-sucursal",
        sucursal: nombreDeLaSucursal(i.sucursalId),
        detalle: `${formatearCantidad(i.porcentaje)} %`,
      })),
    })),
  };
}

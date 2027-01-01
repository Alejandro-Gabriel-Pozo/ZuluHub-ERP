import { z } from "zod";
import { ALICUOTAS_DE_COMPRA, TIPOS_DE_COMPROBANTE_DE_PROVEEDOR } from "../modulos/compras/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  decimal,
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";
import {
  aPercepcionesWeb,
  formaDeLasPercepciones,
  motivoDeLaDiferencia,
  formaDeIvaImpreso,
  ivaImpresoQueSale,
  type IvaImpresoWeb,
  formaEnDolares,
  type EnDolaresWeb,
  formaDeConfirmado,
  confirmadoQueSale,
  formaDeCotizarFactura,
  formaDeLineaDeFactura,
  entradaDeCotizarFactura,
  type EntradaWebDeCotizarFactura,
  type PercepcionWeb,
} from "./entradas-de-comprar";

/**
 * La frontera de «Nuevo gasto» (Compras GS-2): de lo que manda el navegador a lo que recibe `registrarGasto`. Lista de permitidos (`strictObject`): solo se toman las claves declaradas; la empresa, la persona, el
 * estado, el rubro del libro y cualquier importe calculado (neto de línea, IVA, total calculado) NO se leen del pedido: los pone o los calcula el servidor. Los importes y los porcentajes viajan como TEXTO decimal,
 * nunca `number`. Un opcional en blanco es «no hay». Qué tipo, número, alícuota, total, rubro o suma valen lo decide el dominio dentro de la transacción (`leerGasto`, `calcularComprobante`): acá solo la forma.
 * La lista de gastos y la ficha reutilizan las entradas de las facturas (el cursor `AAAA-MM-DD|id` y el id): una regla, un lugar.
 * Previene: un gasto con una empresa, una persona o un importe que diga el navegador. Chequeo: `entradas-de-gastos.test.ts`.
 */

const enBlancoEsNada = (valor: string | null | undefined): string | null =>
  valor === undefined || valor === null || valor.trim() === "" ? null : valor;

const formaDelRenglon = z.strictObject({
  rubroId: identificador,
  /** O el neto del renglón o, con `netoARepartir`, su porcentaje (que no se mezclen lo decide el dominio). */
  neto: decimal.optional(),
  porcentaje: decimal.optional(),
  alicuota: z.enum(ALICUOTAS_DE_COMPRA).nullish(),
});

const formaDeLaImputacion = z.strictObject({
  sucursalId: identificador.nullish(),
  porcentaje: decimal,
});

const formaDelGasto = z.strictObject({
  tipo: z.enum(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR),
  puntoDeVenta: entero,
  numero: entero,
  fecha: texto,
  vencimientoDePago: texto.nullish(),
  periodo: texto.nullish(),
  periodoDelGasto: texto.nullish(),
  enDolares: formaEnDolares.nullish(),
  renglones: z.array(formaDelRenglon).min(1),
  /** «Repartir por porcentaje»: el neto del gasto, que el servidor reparte entre los renglones. */
  netoARepartir: decimal.optional(),
  percepciones: formaDeLasPercepciones,
  totalSegunFactura: decimal,
  cuitDelProveedor: texto.nullish(),
  condicionIva: texto.nullish(),
  motivoDeLaDiferencia: motivoDeLaDiferencia.nullish(),
  ivaImpreso: formaDeIvaImpreso.nullish(),
  confirmado: formaDeConfirmado.nullish(),
  imputaciones: z.array(formaDeLaImputacion).min(1),
});

/** La cotización de un gasto: la de una factura y, «por porcentaje», el neto a repartir y el porcentaje de cada renglón en lugar de su neto. */
const formaDeCotizar = formaDeCotizarFactura.extend({
  netoARepartir: decimal.optional(),
  lineas: z
    .array(
      formaDeLineaDeFactura
        .omit({ renglon: true })
        .extend({ precioNeto: decimal.optional(), porcentaje: decimal.optional() }),
    )
    .min(1),
});

export type EntradaWebDeCotizarGasto = Omit<EntradaWebDeCotizarFactura, "lineas"> &
  Readonly<{
    netoARepartir?: string;
    lineas: readonly Readonly<{
      cantidadFacturada: string;
      precioNeto?: string;
      porcentaje?: string;
      alicuota: string | null;
    }>[];
  }>;

export function entradaDeCotizarGasto(
  crudo: unknown,
): Resultado<EntradaWebDeCotizarGasto, ErrorDeEntrada> {
  const forma = leer(formaDeCotizar, crudo);
  if (!forma.ok) return forma;
  const { netoARepartir, lineas, ...factura } = forma.valor;
  // Lo demás se lee con la MISMA entrada de la factura (una regla, un lugar): los netos van en cero solo para pasar su forma y se reponen después.
  const comun = entradaDeCotizarFactura({
    ...factura,
    lineas: lineas.map((l) => ({
      cantidadFacturada: l.cantidadFacturada,
      precioNeto: "0",
      alicuota: l.alicuota,
    })),
  });
  if (!comun.ok) return comun;
  return ok({
    ...comun.valor,
    ...(netoARepartir === undefined ? {} : { netoARepartir }),
    lineas: lineas.map((l) => ({
      cantidadFacturada: l.cantidadFacturada,
      ...(l.precioNeto === undefined ? {} : { precioNeto: l.precioNeto }),
      ...(l.porcentaje === undefined ? {} : { porcentaje: l.porcentaje }),
      alicuota: l.alicuota ?? null,
    })),
  });
}

const formaDeRegistrar = z.strictObject({
  clave: identificador,
  proveedorId: identificador,
  gasto: formaDelGasto,
});

export type EntradaWebDeRegistrarGasto = Readonly<{
  clave: string;
  proveedorId: string;
  gasto: Readonly<{
    tipo: (typeof TIPOS_DE_COMPROBANTE_DE_PROVEEDOR)[number];
    puntoDeVenta: number;
    numero: number;
    fecha: string;
    vencimientoDePago: string | null;
    periodo: string | null;
    periodoDelGasto?: string;
    enDolares?: EnDolaresWeb;
    renglones: readonly Readonly<{
      rubroId: string;
      neto?: string;
      porcentaje?: string;
      alicuota: string | null;
    }>[];
    netoARepartir?: string;
    percepciones: readonly PercepcionWeb[];
    totalSegunFactura: string;
    cuitDelProveedor: string | null;
    condicionIva: string | null;
    motivoDeLaDiferencia: string | null;
    ivaImpreso?: IvaImpresoWeb;
    confirmado?: Readonly<{ diferencia?: string }>;
    imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  }>;
}>;

export function entradaDeRegistrarGasto(
  crudo: unknown,
): Resultado<EntradaWebDeRegistrarGasto, ErrorDeEntrada> {
  const forma = leer(formaDeRegistrar, crudo);
  if (!forma.ok) return forma;
  const g = forma.valor.gasto;
  return ok({
    clave: forma.valor.clave,
    proveedorId: forma.valor.proveedorId,
    gasto: {
      tipo: g.tipo,
      puntoDeVenta: g.puntoDeVenta,
      numero: g.numero,
      fecha: g.fecha,
      vencimientoDePago: enBlancoEsNada(g.vencimientoDePago),
      periodo: enBlancoEsNada(g.periodo),
      ...(g.periodoDelGasto ? { periodoDelGasto: g.periodoDelGasto } : {}),
      ...(g.enDolares ? { enDolares: g.enDolares } : {}),
      renglones: g.renglones.map((r) => ({
        rubroId: r.rubroId,
        ...(r.neto === undefined ? {} : { neto: r.neto }),
        ...(r.porcentaje === undefined ? {} : { porcentaje: r.porcentaje }),
        alicuota: r.alicuota ?? null,
      })),
      ...(g.netoARepartir === undefined ? {} : { netoARepartir: g.netoARepartir }),
      percepciones: aPercepcionesWeb(g.percepciones),
      totalSegunFactura: g.totalSegunFactura,
      cuitDelProveedor: enBlancoEsNada(g.cuitDelProveedor),
      condicionIva: enBlancoEsNada(g.condicionIva),
      motivoDeLaDiferencia: g.motivoDeLaDiferencia ?? null,
      ...ivaImpresoQueSale(g.ivaImpreso),
      ...confirmadoQueSale(g.confirmado),
      imputaciones: g.imputaciones.map((i) => ({
        sucursalId: i.sucursalId ?? null,
        porcentaje: i.porcentaje,
      })),
    },
  });
}

const formaDeAjustar = z.strictObject({
  clave: identificador,
  comprobanteId: identificador,
  /** El número del ajuste cuya imputación vio quien ajusta (0 = la original). */
  sobreAjuste: entero,
  motivo: texto,
  imputaciones: z.array(formaDeLaImputacion).min(1),
});

export type EntradaWebDeAjustarImputacion = Readonly<{
  clave: string;
  comprobanteId: string;
  sobreAjuste: number;
  motivo: string;
  imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
}>;

/** La frontera de «Ajustar imputación» (Compras GS-3): solo el reparto nuevo, el motivo, el ajuste que se vio y la clave del envío; el cargo, el IVA y la empresa no se leen del pedido. */
export function entradaDeAjustarImputacion(
  crudo: unknown,
): Resultado<EntradaWebDeAjustarImputacion, ErrorDeEntrada> {
  const forma = leer(formaDeAjustar, crudo);
  if (!forma.ok) return forma;
  const a = forma.valor;
  return ok({
    clave: a.clave,
    comprobanteId: a.comprobanteId,
    sobreAjuste: a.sobreAjuste,
    motivo: a.motivo,
    imputaciones: a.imputaciones.map((i) => ({
      sucursalId: i.sucursalId ?? null,
      porcentaje: i.porcentaje,
    })),
  });
}

const formaDeAnular = z.strictObject({ comprobanteId: identificador, motivo: texto });

export type EntradaWebDeAnularGasto = Readonly<{ comprobanteId: string; motivo: string }>;

/** La frontera de «Anular» un gasto (Compras GS-3): el gasto y el motivo; quién anula lo decide el servidor. */
export function entradaDeAnularGasto(
  crudo: unknown,
): Resultado<EntradaWebDeAnularGasto, ErrorDeEntrada> {
  const forma = leer(formaDeAnular, crudo);
  if (!forma.ok) return forma;
  return ok({ comprobanteId: forma.valor.comprobanteId, motivo: forma.valor.motivo });
}

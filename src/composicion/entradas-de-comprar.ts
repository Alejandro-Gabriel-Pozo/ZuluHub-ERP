import { z } from "zod";
import {
  ALICUOTAS_DE_COMPRA,
  TIPOS_DE_COMPROBANTE_DE_PROVEEDOR,
  TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
  leerMotivoDeLaDiferencia,
  type TipoDeTributoQueSeCarga,
} from "../modulos/compras/publico";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { textoDeBusquedaDeProductoDesdeTexto } from "../primitivas/texto/termino-de-busqueda-de-producto";
import { UNIDADES } from "../primitivas/unidades/unidades";
import {
  decimal,
  entero,
  identificador,
  leer,
  texto,
  type ErrorDeEntrada,
} from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «productos para comprar» (compras, PR 5): de lo que pide la pantalla a lo que acepta la consulta. Pura: sin base ni servidor. Solo se toma `texto`; la empresa, la persona, el
 * tope y el orden los pone el servidor. El texto pasa por la lista de permitidos de la búsqueda de productos (la misma del catálogo: ningún nombre tiene lo que ella rechaza); vacío es
 * «sin filtro». Un texto que ella rechaza NO ensancha la búsqueda: es «nada puede coincidir» (`ninguno: true`), la misma regla que la lista de productos.
 * Previene: un filtro libre que llega sin validar a la consulta, y un filtro inválido que se ignora y muestra todo. Chequeo: `entradas-de-comprar.test.ts`.
 */

const forma = z.object({ texto: texto.optional() });

export type EntradaWebDeProductosParaComprar =
  Readonly<{ ninguno: true }> | Readonly<{ ninguno: false; texto: string | undefined }>;

export function entradaDeProductosParaComprar(
  crudo: unknown,
): Resultado<EntradaWebDeProductosParaComprar, ErrorDeEntrada> {
  const leida = leer(forma, crudo ?? {});
  if (!leida.ok) return leida;
  const busqueda = textoDeBusquedaDeProductoDesdeTexto(leida.valor.texto ?? "");
  if (!busqueda.ok) return ok({ ninguno: true });
  return ok({ ninguno: false, texto: busqueda.valor ?? undefined });
}

/**
 * La frontera de «cotizar la compra» (cuánto entra al stock y cuánto cuesta, antes de guardar): de lo que escribe la pantalla a los renglones que acepta la consulta. Solo se toman los campos
 * declarados de cada renglón (el producto, la unidad de compra de la lista de unidades, la cantidad, el peso real, cómo se paga el precio y el precio, todo como TEXTO decimal: nunca `number`);
 * la presentación elegida (opcional: sin ella se compra en una unidad) viaja como identificador y el servidor comprueba que sea del producto, de la empresa y activa. Que la cantidad, el precio y las unidades tengan sentido lo decide el servidor con la misma cuenta del alta.
 * Previene: dinero o cantidades como `number`, y un renglón con campos que el navegador inventó. Chequeo: `entradas-de-comprar.test.ts`.
 */
export const unidad = z.string().refine((u) => Object.hasOwn(UNIDADES, u));

const formaDeRenglon = z.object({
  productoId: identificador,
  presentacionId: identificador.nullish(),
  unidadDeCompraId: unidad,
  cantidad: decimal,
  pesoReal: decimal.nullish(),
  precioPor: z.enum(["PRESENTACION", "UNIDAD"]),
  unidadDePrecioId: unidad.nullish(),
  precio: decimal.nullish(),
});

const formaDeCotizar = z.object({ renglones: z.array(formaDeRenglon).min(1) });

export type EntradaWebDeCotizarCompra = Readonly<{
  renglones: readonly Readonly<{
    productoId: string;
    presentacionId: string | null;
    unidadDeCompraId: string;
    cantidad: string;
    pesoReal: string | null;
    precioPor: "PRESENTACION" | "UNIDAD";
    unidadDePrecioId: string | null;
    precio: string | null;
  }>[];
}>;

/** Los renglones ya leídos con su forma, a los que acepta la consulta y el alta: los opcionales ausentes (presentación, peso, precio) son `null`. Un solo lugar para la cotización y para «Comprar y recibir». */
const aRenglonesDeCompra = (
  renglones: readonly z.infer<typeof formaDeRenglon>[],
): EntradaWebDeCotizarCompra["renglones"] =>
  renglones.map((r) => ({
    productoId: r.productoId,
    presentacionId: r.presentacionId ?? null,
    unidadDeCompraId: r.unidadDeCompraId,
    cantidad: r.cantidad,
    pesoReal: r.pesoReal ?? null,
    precioPor: r.precioPor,
    unidadDePrecioId: r.unidadDePrecioId ?? null,
    precio: r.precio ?? null,
  }));

export function entradaDeCotizarCompra(
  crudo: unknown,
): Resultado<EntradaWebDeCotizarCompra, ErrorDeEntrada> {
  const forma = leer(formaDeCotizar, crudo);
  if (!forma.ok) return forma;
  return ok({ renglones: aRenglonesDeCompra(forma.valor.renglones) });
}

/**
 * La frontera de «Comprar y recibir» (compras PR 6b): de lo que manda la pantalla a lo que acepta `registrarCompra`. Solo se toman los campos declarados: la clave del envío (un UUID que genera la
 * pantalla por intento: es la idempotencia), el proveedor, el depósito si la sucursal tiene más de uno, el remito (opcional: punto de venta, número y fecha) y los renglones (los mismos de la
 * cotización). La empresa, la persona y la sucursal NO se leen del pedido: las pone el servidor. Los importes y las cantidades viajan como TEXTO decimal, nunca `number`. Qué punto de venta, número, fecha,
 * cantidad o precio valen lo decide el dominio dentro de la transacción (`leerRemito`, `calcularLinea`): acá solo la forma. Un remito a medio llenar NO se descarta: se rechaza (nunca se guarda una compra sin el remito que la
 * persona empezó a escribir). Todo en blanco es «sin remito».
 * Previene: dinero o cantidades como `number`, una compra con campos que el navegador inventó y una compra con la empresa o la sucursal que diga el navegador. Chequeo: `entradas-de-comprar.test.ts`.
 */
const formaDeRemito = z.object({ puntoDeVenta: entero, numero: entero, fecha: texto });
export const formaDelRemitoEscrito = z.object({ puntoDeVenta: texto, numero: texto, fecha: texto });

/**
 * La factura que llega con la compra (nivel «Con factura»; Compras PR 7): el tipo de la lista de comprobantes, el punto de venta y el número (enteros), la fecha, el vencimiento de pago (opcional), cada línea
 * con el renglón de la compra al que corresponde, su cantidad, su precio neto y su alícuota (de la lista de alícuotas), las percepciones (opcional), el total según la factura y, solo en la primera factura de un
 * proveedor sin CUIT, el CUIT y la condición frente al IVA. Los importes y las cantidades viajan como TEXTO decimal, nunca `number`. Un campo en blanco de los opcionales es «no hay». Qué tipo, número, alícuota o total valen
 * lo decide el dominio dentro de la transacción (`leerFactura`, `calcularComprobante`): acá solo la forma. NO existe un campo para el pago (se declara aparte, PR 8) ni para el importe de los totales calculados.
 */
const enBlancoEsNada = (valor: string | null | undefined): string | null =>
  valor === undefined || valor === null || valor.trim() === "" ? null : valor;

/**
 * Las percepciones de la factura (PERCEP-1): una lista cerrada con a lo sumo una por tipo (los que se cargan; no «sin clasificar»), cada una con su importe como TEXTO decimal y, solo en «otro tributo», su descripción. Qué importe, qué
 * descripción y qué tipos se repiten lo decide el dominio (`leerPercepciones`); acá solo la forma. Ausente, `null` o vacía es «no hay». Una regla, un lugar: la usan «Comprar y recibir», «Cotizar», «Cargar factura», el reemplazo y el gasto.
 */
export const formaDeLasPercepciones = z
  .array(
    z.strictObject({
      tipo: z.enum(TIPOS_DE_TRIBUTO_QUE_SE_CARGAN),
      importe: decimal,
      descripcion: texto.nullish(),
    }),
  )
  .max(TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.length)
  .nullish();

export type PercepcionWeb = Readonly<{
  tipo: TipoDeTributoQueSeCarga;
  importe: string;
  descripcion: string | null;
}>;

/** Las percepciones leídas con su forma: la descripción en blanco es «no hay» y sin percepciones es la lista vacía. */
export const aPercepcionesWeb = (
  percepciones: z.infer<typeof formaDeLasPercepciones>,
): readonly PercepcionWeb[] =>
  (percepciones ?? []).map((p) => ({
    tipo: p.tipo,
    importe: p.importe,
    descripcion: enBlancoEsNada(p.descripcion),
  }));

export const formaDeLineaDeFactura = z.strictObject({
  renglon: entero,
  cantidadFacturada: decimal,
  precioNeto: decimal,
  alicuota: z.enum(ALICUOTAS_DE_COMPRA).nullish(),
});

/**
 * El motivo de la diferencia con el total del papel (COM-02b): una línea de 1 a 500 caracteres con una letra, leída por la MISMA función del dominio que lo valida al guardar (una regla, un lugar). Vacío, solo espacios o más largo no entra:
 * la pantalla no manda un motivo que no escribió. Que corresponda (fuera del tope) lo decide el servidor al guardar. La usan la factura, el gasto y la nota.
 */
export const motivoDeLaDiferencia = z
  .string()
  .refine((valor) => typeof leerMotivoDeLaDiferencia(valor) === "string", {
    message: "motivo de la diferencia inválido",
  });

/** Lo que la persona confirmó tras un aviso del servidor (la diferencia con el total): cada campo nombra el valor avisado. Lo comparten la factura, el gasto y la nota. */
export const formaDeConfirmado = z.strictObject({
  diferencia: decimal.optional(),
});

/** Solo lo que vino confirmado (sin claves en `undefined`). */
export const confirmadoQueSale = (c: z.infer<typeof formaDeConfirmado> | null | undefined) =>
  c === undefined || c === null
    ? {}
    : {
        confirmado: c.diferencia === undefined ? {} : { diferencia: c.diferencia },
      };

/** El IVA tal como está impreso en el papel, por alícuota (A-68): texto decimal; el motivo solo si queda fuera de la tolerancia. Qué es válido lo decide el dominio (`calcularComprobante`). */
export const formaDeIvaImpreso = z.strictObject({
  importes: z
    .array(z.strictObject({ alicuota: z.enum(ALICUOTAS_DE_COMPRA), importe: decimal }))
    .max(ALICUOTAS_DE_COMPRA.length),
  motivo: texto.nullish(),
});

/** El IVA impreso que vino, sin claves en `undefined`; nada si no se escribió ninguno. */
export const ivaImpresoQueSale = (i: z.infer<typeof formaDeIvaImpreso> | null | undefined) =>
  i === undefined || i === null || i.importes.length === 0
    ? {}
    : { ivaImpreso: { importes: i.importes, motivo: i.motivo ?? null } };

/** Una factura en dólares (DEC-COM-274): el total original y la cotización, como texto decimal; los importes cargados van en pesos. */
export const formaEnDolares = z.strictObject({ totalOriginal: decimal, cotizacion: decimal });

export type EnDolaresWeb = Readonly<{ totalOriginal: string; cotizacion: string }>;

export const formaDeFactura = z.strictObject({
  tipo: z.enum(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR),
  puntoDeVenta: entero,
  numero: entero,
  fecha: texto,
  vencimientoDePago: texto.nullish(),
  /** El mes de IVA (`AAAA-MM`, opcional; PERIODO-1): lo lee y lo valida el dominio (`leerPeriodo` y `validarElPeriodoDelComprobante`). */
  periodo: texto.nullish(),
  lineas: z.array(formaDeLineaDeFactura).min(1),
  percepciones: formaDeLasPercepciones,
  totalSegunFactura: decimal,
  cuitDelProveedor: texto.nullish(),
  condicionIva: texto.nullish(),
  motivoDeLaDiferencia: motivoDeLaDiferencia.nullish(),
  ivaImpreso: formaDeIvaImpreso.nullish(),
  enDolares: formaEnDolares.nullish(),
  confirmado: formaDeConfirmado.nullish(),
});

export type IvaImpresoWeb = Readonly<{
  importes: readonly Readonly<{ alicuota: string; importe: string }>[];
  motivo: string | null;
}>;

export type FacturaWebDeRegistrarCompra = Readonly<{
  enDolares?: EnDolaresWeb;
  ivaImpreso?: IvaImpresoWeb;
  tipo: (typeof TIPOS_DE_COMPROBANTE_DE_PROVEEDOR)[number];
  puntoDeVenta: number;
  numero: number;
  fecha: string;
  vencimientoDePago: string | null;
  periodo: string | null;
  lineas: readonly Readonly<{
    renglon: number;
    cantidadFacturada: string;
    precioNeto: string;
    alicuota: string | null;
  }>[];
  percepciones: readonly PercepcionWeb[];
  totalSegunFactura: string;
  cuitDelProveedor: string | null;
  condicionIva: string | null;
  motivoDeLaDiferencia: string | null;
  confirmado?: Readonly<{ diferencia?: string }>;
}>;

/** La factura leída con su forma, a la que acepta el caso de uso: los opcionales en blanco son `null`. Un solo lugar para «Comprar y recibir» y para «Cambiar el comprobante de la compra». */
export const aFacturaWeb = (f: z.infer<typeof formaDeFactura>): FacturaWebDeRegistrarCompra => ({
  tipo: f.tipo,
  puntoDeVenta: f.puntoDeVenta,
  numero: f.numero,
  fecha: f.fecha,
  vencimientoDePago: enBlancoEsNada(f.vencimientoDePago),
  periodo: enBlancoEsNada(f.periodo),
  lineas: f.lineas.map((l) => ({
    renglon: l.renglon,
    cantidadFacturada: l.cantidadFacturada,
    precioNeto: l.precioNeto,
    alicuota: l.alicuota ?? null,
  })),
  percepciones: aPercepcionesWeb(f.percepciones),
  totalSegunFactura: f.totalSegunFactura,
  cuitDelProveedor: enBlancoEsNada(f.cuitDelProveedor),
  condicionIva: enBlancoEsNada(f.condicionIva),
  motivoDeLaDiferencia: f.motivoDeLaDiferencia ?? null,
  ...ivaImpresoQueSale(f.ivaImpreso),
  ...(f.enDolares ? { enDolares: f.enDolares } : {}),
  ...confirmadoQueSale(f.confirmado),
});

/**
 * La frontera de «cotizar la factura» (las cuentas antes de guardar; Compras PR 7): solo lo que entra en la cuenta (el tipo, cada línea con su cantidad, su precio neto y su alícuota, las percepciones y el total según la factura),
 * con las mismas formas y listas que la factura de «Comprar y recibir». Todo como TEXTO decimal. Lo que la cuenta rechaza lo dice el servidor con el mismo error del alta.
 */
export const formaDeCotizarFactura = z.strictObject({
  tipo: z.enum(TIPOS_DE_COMPROBANTE_DE_PROVEEDOR),
  lineas: z.array(formaDeLineaDeFactura.omit({ renglon: true })).min(1),
  percepciones: formaDeLasPercepciones,
  totalSegunFactura: decimal,
  ivaImpreso: formaDeIvaImpreso.nullish(),
});

export type EntradaWebDeCotizarFactura = Readonly<{
  tipo: (typeof TIPOS_DE_COMPROBANTE_DE_PROVEEDOR)[number];
  lineas: readonly Readonly<{
    cantidadFacturada: string;
    precioNeto: string;
    alicuota: string | null;
  }>[];
  percepciones: readonly PercepcionWeb[];
  totalSegunFactura: string;
  ivaImpreso?: IvaImpresoWeb;
}>;

export function entradaDeCotizarFactura(
  crudo: unknown,
): Resultado<EntradaWebDeCotizarFactura, ErrorDeEntrada> {
  const forma = leer(formaDeCotizarFactura, crudo);
  if (!forma.ok) return forma;
  return ok({
    tipo: forma.valor.tipo,
    lineas: forma.valor.lineas.map((l) => ({
      cantidadFacturada: l.cantidadFacturada,
      precioNeto: l.precioNeto,
      alicuota: l.alicuota ?? null,
    })),
    percepciones: aPercepcionesWeb(forma.valor.percepciones),
    totalSegunFactura: forma.valor.totalSegunFactura,
    ...ivaImpresoQueSale(forma.valor.ivaImpreso),
  });
}

const formaDeRegistrar = z.object({
  clave: identificador,
  proveedorId: identificador,
  depositoId: identificador.nullish(),
  remito: formaDelRemitoEscrito.nullish(),
  renglones: z.array(formaDeRenglon).min(1),
  factura: formaDeFactura.nullish(),
});

export type EntradaWebDeRegistrarCompra = Readonly<{
  clave: string;
  proveedorId: string;
  depositoId: string | null;
  remito: Readonly<{ puntoDeVenta: number; numero: number; fecha: string }> | null;
  renglones: EntradaWebDeCotizarCompra["renglones"];
  /** La factura de la compra («Con factura»); `null` sin factura. El nivel de la empresa lo decide el servidor: una factura en «Sin factura» (o su falta en «Con factura») se rechaza ahí. */
  factura: FacturaWebDeRegistrarCompra | null;
}>;

const enBlanco = (valor: string): boolean => valor.trim() === "";

/** El remito tal como se escribió: todo en blanco (o ausente) es «sin remito»; a medio llenar se rechaza (nunca se guarda una compra distinta de la que la persona empezó a escribir). Lo comparten «Nueva compra» y «Recibir». */
export function leerElRemitoEscrito(
  escrito: Readonly<{ puntoDeVenta: string; numero: string; fecha: string }> | null | undefined,
): Resultado<
  Readonly<{ puntoDeVenta: number; numero: number; fecha: string }> | null,
  ErrorDeEntrada
> {
  if (
    escrito === undefined ||
    escrito === null ||
    (enBlanco(escrito.puntoDeVenta) && enBlanco(escrito.numero) && enBlanco(escrito.fecha))
  ) {
    return ok(null);
  }
  return leer(formaDeRemito, escrito);
}

export function entradaDeRegistrarCompra(
  crudo: unknown,
): Resultado<EntradaWebDeRegistrarCompra, ErrorDeEntrada> {
  const forma = leer(formaDeRegistrar, crudo);
  if (!forma.ok) return forma;
  const remito = leerElRemitoEscrito(forma.valor.remito);
  if (!remito.ok) return remito;
  return ok({
    clave: forma.valor.clave,
    proveedorId: forma.valor.proveedorId,
    depositoId: forma.valor.depositoId ?? null,
    remito: remito.valor,
    renglones: aRenglonesDeCompra(forma.valor.renglones),
    factura:
      forma.valor.factura === undefined || forma.valor.factura === null
        ? null
        : aFacturaWeb(forma.valor.factura),
  });
}

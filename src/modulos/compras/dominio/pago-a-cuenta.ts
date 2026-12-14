import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte, textoDeImporte } from "./decimal";
import { huellaDeComando } from "./huella";
import { repartoDelGasto } from "./reparto-del-gasto";
import { esUuid } from "./identificadores";
import {
  leerPagoConMedios,
  resolverLosMedios,
  type ErrorDeLosMedios,
  type ErrorDePago,
  type LineaDePago,
  type SalidaDeCaja,
} from "./pago";
import {
  camposDeHuellaDeRetencion,
  leerRetenciones,
  type ErrorDeRetencion,
  type RetencionPedida,
} from "./retencion";

/**
 * El PAGO A CUENTA de un proveedor y el ANTICIPO (Compras CP-2a; decisiones del dueño del 04/12/2026). Un pago a cuenta cancela deuda del proveedor en el libro de saldos: lo transferido (la suma de los medios) más las retenciones
 * practicadas; imputa a una o varias facturas (o gastos), hasta lo pendiente de cada una, y lo que sobra queda como SALDO A FAVOR sin pedir confirmación (D1). Un anticipo es un pago sin factura: todo queda como saldo a favor,
 * que una persona aplica después. Puro: sin reloj ni azar; todo en centavos enteros (`bigint`), nunca `number`.
 *
 * Cómo queda en el libro (origen `compras.pago_a_proveedor`, el id del pago; el orden distingue cada asiento):
 *  · orden 1: `PAGO_A_PROVEEDOR` por lo transferido que se imputó (en un anticipo, `CREDITO_A_FAVOR` por todo lo transferido, sin imputar);
 *  · orden 2: `CREDITO_A_FAVOR` por el excedente de lo transferido (lo que no se imputó), sin imputar;
 *  · orden 10 + n: `RETENCION_PRACTICADA` de la retención n, repartida proporcional a lo imputado a cada factura (`reparto-del-pago-a-cuenta.ts`, DEC-COM-176); lo que no se pueda imputar queda abierto.
 * Cancelado = transferido + Σ retenciones = Σ imputado + excedente.
 */
export const ORIGEN_DEL_PAGO_A_CUENTA = "compras.pago_a_proveedor";
export const CLASE_DEL_PAGO_A_CUENTA = "PAGO_A_PROVEEDOR";
export const CLASE_DEL_CREDITO_A_FAVOR = "CREDITO_A_FAVOR";
export const CLASE_DE_LA_RETENCION = "RETENCION_PRACTICADA";
export const ORDEN_DEL_PAGO_A_CUENTA = 1;
export const ORDEN_DEL_EXCEDENTE = 2;
/** El orden del asiento de la retención `numero` (1, 2, 3…): 11, 12, 13…, lejos de los dos primeros. */
export const ordenDeLaRetencion = (numero: number): number => 10 + numero;
/** El texto del espejo: un código, no un texto que vea el cliente (el motivo de la anulación queda en el pago). */
export const DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA = "ANULACION-DE-PAGO-A-CUENTA";

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_ASIENTO = "3b6f0d84-71c2-4a95-8e1d-c5a09f2b7e43";
const ESPACIO_DE_LA_IMPUTACION = "d81e5c27-94ab-4f30-b6d2-0a7c3e9f1b58";
const ESPACIO_DEL_ESPEJO = "6a2c9e51-0f7d-4b83-a4e6-b19d5c8f3a07";
const ESPACIO_DE_LA_ANULACION_DE_RETENCION = "3b9c6e24-8d51-4a07-b1f3-5c2e9a7d0f68";
const ESPACIO_DE_LA_DESIMPUTACION = "f04b7a96-3e18-4c52-9d0a-7e6c2b8d1f39";

/** La clave del libro del asiento `orden` de un pago a cuenta: una por asiento, derivada del pago, así que reintentar repite la misma y el libro devuelve lo hecho. */
export const claveDelAsientoDelPagoACuenta = (pagoId: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DEL_ASIENTO, [pagoId, String(orden)]);
/** La clave de la imputación que hace el asiento `orden` al pagar (una operación por asiento). */
export const claveDeLaImputacionDelPagoACuenta = (pagoId: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION, [pagoId, String(orden)]);
/** La clave del espejo del asiento de UNA retención, derivada de la clave del pedido de anular: repetir el mismo pedido da la misma clave. */
export const claveDeLaAnulacionDeRetencion = (clave: string, numero: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_ANULACION_DE_RETENCION, [clave, String(numero)]);
export const claveDelEspejoDelPagoACuenta = (pagoId: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DEL_ESPEJO, [pagoId, String(orden)]);
export const claveDeLaDesimputacionDelPagoACuenta = (
  pagoId: string,
  orden: number,
  saldadoId: string,
): string => uuidV5DeLista(ESPACIO_DE_LA_DESIMPUTACION, [pagoId, String(orden), saldadoId]);

/** El tope de un asiento del libro en centavos (999.999.999,99): lo transferido de un pago no lo pasa. */
const TOPE_DEL_IMPORTE_DEL_LIBRO = 99_999_999_999n;

export type TipoDePagoACuenta = "PAGO" | "ANTICIPO";

/** Cuántas facturas admite un solo pago a cuenta (el libro admite hasta 1000 renglones por imputación; acá, mucho menos). */
export const MAXIMO_DE_FACTURAS_POR_PAGO_A_CUENTA = 100;
/** Cuántas sucursales se pueden elegir en un anticipo. */
export const MAXIMO_DE_SUCURSALES_DEL_ANTICIPO = 20;

export type ImputacionPedida = Readonly<{ comprobanteId: string; importe: string }>;
export type ErrorDePagoACuenta =
  | ErrorDePago
  | ErrorDeLosMedios
  | ErrorDeRetencion
  | "IDENTIFICADOR_INVALIDO"
  | "IMPUTACION_DE_PAGO_INVALIDA";

type Comun = Readonly<{
  fechaDePago: string;
  /** Las líneas de medio con su importe: la suma es lo transferido. */
  medios: readonly LineaDePago[];
  /** Lo transferido en centavos (la suma de los medios; mayor que cero). */
  transferido: bigint;
  retenciones: readonly RetencionPedida[];
}>;

export type PagoACuentaPedido = Comun &
  Readonly<{
    /** `null` = «lo más antiguo» (lo calcula el servidor con el libro, nunca el navegador). Con una lista, esas facturas con esos importes. */
    imputaciones: readonly ImputacionPedida[] | null;
  }>;
/** El porcentaje de una sucursal en el reparto del anticipo (texto decimal de dos decimales). `null` = «sin sucursal», que solo puede ir solo y al 100 %. */
export type PorcentajeDelAnticipo = Readonly<{ sucursalId: string | null; porcentaje: string }>;
export type AnticipoPedido = Comun &
  Readonly<{
    sucursalIds: readonly string[];
    /** El reparto a mano (igual que el de un gasto); `null` si el pedido no lo trae: partes iguales entre `sucursalIds`. */
    porcentajes: readonly PorcentajeDelAnticipo[] | null;
  }>;

const comoObjeto = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/** La fecha, los medios (siempre con su importe: lo transferido es su suma) y las retenciones, que comparten el pago y el anticipo. */
function leerLoComun(valor: unknown, ahora: Date): Resultado<Comun, ErrorDePagoACuenta> {
  const p = comoObjeto(valor);
  // Un pago a cuenta no trae un medio «por el total»: no hay total que lo diga. Siempre `medios`, cada uno con su importe.
  if (p["medios"] === undefined || p["medio"] !== undefined) return err("MEDIO_INVALIDO");
  const pago = leerPagoConMedios({ fechaDePago: p["fechaDePago"], medios: p["medios"] }, ahora);
  if (!pago.ok) return pago;
  let suma = 0n;
  for (const m of pago.valor.medios)
    suma += m.importe === null ? 0n : (leerImporte(m.importe) ?? 0n);
  // Lo transferido es positivo y cabe en un asiento del libro (999.999.999,99).
  if (suma <= 0n || suma > TOPE_DEL_IMPORTE_DEL_LIBRO) return err("MEDIO_INVALIDO");
  const lineas = resolverLosMedios(pago.valor.medios, textoDeImporte(suma));
  if (!lineas.ok) return lineas;
  const retenciones = leerRetenciones(p["retenciones"], ahora);
  if (!retenciones.ok) return retenciones;
  return ok({
    fechaDePago: pago.valor.fechaDePago,
    medios: lineas.valor,
    transferido: suma,
    retenciones: retenciones.valor,
  });
}

/**
 * El pago a cuenta pedido: o trae `imputaciones` (una lista de facturas con su importe; vacía = todo a saldo a favor) o trae `loMasAntiguo: true` (lo reparte el servidor); las dos cosas juntas no se admiten. Sin ninguna de las dos,
 * todo queda como saldo a favor. Una factura no se repite en la lista y cada importe es mayor que cero.
 */
export function leerPagoACuenta(
  valor: unknown,
  ahora: Date,
): Resultado<PagoACuentaPedido, ErrorDePagoACuenta> {
  const comun = leerLoComun(valor, ahora);
  if (!comun.ok) return comun;
  const p = comoObjeto(valor);
  const masAntiguo = p["loMasAntiguo"];
  if (masAntiguo !== undefined && masAntiguo !== true && masAntiguo !== false) {
    return err("IMPUTACION_DE_PAGO_INVALIDA");
  }
  if (masAntiguo === true) {
    return p["imputaciones"] === undefined
      ? ok({ ...comun.valor, imputaciones: null })
      : err("IMPUTACION_DE_PAGO_INVALIDA");
  }
  const crudas = p["imputaciones"] ?? [];
  if (!Array.isArray(crudas) || crudas.length > MAXIMO_DE_FACTURAS_POR_PAGO_A_CUENTA) {
    return err("IMPUTACION_DE_PAGO_INVALIDA");
  }
  const vistas = new Set<string>();
  const imputaciones: ImputacionPedida[] = [];
  for (const cruda of crudas as readonly unknown[]) {
    const i = comoObjeto(cruda);
    const comprobanteId = i["comprobanteId"];
    const importe = typeof i["importe"] === "string" ? leerImporte(i["importe"]) : null;
    if (typeof comprobanteId !== "string" || !esUuid(comprobanteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (importe === null || importe <= 0n || vistas.has(comprobanteId)) {
      return err("IMPUTACION_DE_PAGO_INVALIDA");
    }
    vistas.add(comprobanteId);
    imputaciones.push({ comprobanteId, importe: textoDeImporte(importe) });
  }
  return ok({ ...comun.valor, imputaciones });
}

/**
 * El reparto a mano por sucursal de un anticipo o de un ajuste de saldo: una o varias filas `{ sucursalId, porcentaje }` (hasta `MAXIMO_DE_SUCURSALES_DEL_ANTICIPO`), «sin sucursal» (`null`) solo y al 100 %, y la MISMA regla que el
 * reparto de un gasto (`repartoDelGasto`: dos decimales, sin repetir, suma exacta 100). Devuelve las filas normalizadas y en el orden fijo del libro. Una regla, un lugar: la usan `leerAnticipo` y `leerAjusteDeSaldo`.
 */
export function leerElRepartoPorSucursal(
  reparto: unknown,
): Resultado<readonly PorcentajeDelAnticipo[], "IMPUTACION_DE_PAGO_INVALIDA"> {
  if (
    !Array.isArray(reparto) ||
    reparto.length === 0 ||
    reparto.length > MAXIMO_DE_SUCURSALES_DEL_ANTICIPO
  ) {
    return err("IMPUTACION_DE_PAGO_INVALIDA");
  }
  const pedidas: { sucursalId: string | null; porcentaje: string }[] = [];
  for (const fila of reparto as readonly unknown[]) {
    const f = comoObjeto(fila);
    const id = f["sucursalId"];
    const porcentaje = f["porcentaje"];
    if (typeof porcentaje !== "string") return err("IMPUTACION_DE_PAGO_INVALIDA");
    if (id !== null && (typeof id !== "string" || !esUuid(id))) {
      return err("IMPUTACION_DE_PAGO_INVALIDA");
    }
    pedidas.push({ sucursalId: id, porcentaje });
  }
  if (pedidas.some((p) => p.sucursalId === null) && pedidas.length > 1) {
    return err("IMPUTACION_DE_PAGO_INVALIDA");
  }
  const validado = repartoDelGasto([], pedidas);
  if (!validado.ok) return err("IMPUTACION_DE_PAGO_INVALIDA");
  return ok(validado.valor.map((p) => ({ sucursalId: p.sucursalId, porcentaje: p.porcentaje })));
}

/**
 * El anticipo pedido: lo común más las sucursales (opcionales, una o varias, sin repetir; ninguna = «sin sucursal», D3) o, si viene `reparto`, el reparto a mano por sucursal: la MISMA regla que el de un gasto
 * (`repartoDelGasto`: dos decimales, sin repetir, suma exacta 100; el sobrante de centavos va a la primera sucursal al repartir). `reparto` y `sucursalIds` no van juntos, y «sin sucursal» no se combina con sucursales.
 */
export function leerAnticipo(
  valor: unknown,
  ahora: Date,
): Resultado<AnticipoPedido, ErrorDePagoACuenta> {
  const comun = leerLoComun(valor, ahora);
  if (!comun.ok) return comun;
  const pedido = comoObjeto(valor);
  const crudas = pedido["sucursalIds"] ?? [];
  if (!Array.isArray(crudas) || crudas.length > MAXIMO_DE_SUCURSALES_DEL_ANTICIPO) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const sucursales: string[] = [];
  for (const s of crudas as readonly unknown[]) {
    if (typeof s !== "string" || !esUuid(s) || sucursales.includes(s)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    sucursales.push(s);
  }
  const reparto = pedido["reparto"];
  if (reparto === undefined || reparto === null) {
    return ok({ ...comun.valor, sucursalIds: [...sucursales].sort(), porcentajes: null });
  }
  if (sucursales.length > 0) return err("IMPUTACION_DE_PAGO_INVALIDA");
  const leido = leerElRepartoPorSucursal(reparto);
  if (!leido.ok) return leido;
  const porcentajes = leido.valor;
  return ok({
    ...comun.valor,
    sucursalIds: porcentajes.flatMap((p) => (p.sucursalId === null ? [] : [p.sucursalId])),
    porcentajes,
  });
}

/**
 * La huella del pedido de un pago a cuenta o de un anticipo: cabecera (quién, cuándo, de qué caja) y un renglón por cada medio, retención (con su número: el orden cambia la numeración) e imputación. El mismo pedido da la misma
 * huella aunque las imputaciones lleguen en otro orden; cualquier campo distinto da otra. El `ahora` y lo que calcula el servidor no entran (un reintento seguiría siendo el mismo pedido).
 */
export function huellaDelPagoACuenta(
  operacion: "declarar_pago_a_cuenta" | "registrar_anticipo",
  pedido: Comun,
  extra: Readonly<{
    proveedorId: string;
    modo: string;
    salida: SalidaDeCaja | null;
    imputaciones: readonly ImputacionPedida[];
    sucursalIds: readonly string[];
    /** Solo entra si el pedido lo trae: un pedido sin porcentajes tiene la misma huella que antes. */
    porcentajes?: readonly PorcentajeDelAnticipo[] | null;
  }>,
): string {
  return huellaDeComando(
    operacion,
    [
      extra.proveedorId,
      pedido.fechaDePago,
      extra.modo,
      extra.salida?.cajaId ?? null,
      extra.salida?.motivo ?? null,
    ],
    [
      ...pedido.medios.map((m) => ["medio", m.medio, m.importe]),
      ...pedido.retenciones.map((r, i) => ["retencion", i + 1, ...camposDeHuellaDeRetencion(r)]),
      ...extra.imputaciones.map((i) => ["imputacion", i.comprobanteId, i.importe]),
      ...extra.sucursalIds.map((s) => ["sucursal", s]),
      ...(extra.porcentajes ?? []).map((p) => ["porcentaje", p.sucursalId, p.porcentaje]),
    ],
  );
}

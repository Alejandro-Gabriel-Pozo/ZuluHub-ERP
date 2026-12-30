import { importeCero, restar, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  CLASE_DE_LA_SENA,
  conSigno,
  distribuirPorCentroDeCosto,
  repartirLoMasAntiguo,
  type CargoAbierto,
  type ImputacionRepartida,
  type Reparto,
} from "../../saldos_de_partes/publico";

/**
 * La cobranza a cuenta del cliente (T1b; brief PR-CCB-1, CC-010 del dueño a 015; DEC-CCL-011): un cliente identificado paga CUALQUIER importe, sin ticket. La plata entra a la caja como un ingreso de
 * dinero y el libro la reparte entre sus cargos abiertos, lo más antiguo primero; lo que sobra queda A SU FAVOR. En el libro son hasta dos asientos con el ORIGEN del ingreso de caja:
 *   · orden 1, COBRANZA (−) por lo que se imputa, imputada a los cargos;
 *   · orden 2, CREDITO_A_FAVOR (−) por el excedente, sin imputar (DEC-CCL-012, el molde del pago a cuenta de Compras).
 * Puro: sin reloj ni azar. Las claves salen de la clave del pedido: un reintento repite las mismas y el libro devuelve lo hecho.
 */
export const ORIGEN_DE_LA_COBRANZA_A_CUENTA = "caja.movimiento_de_dinero";
export const CLASE_DE_LA_COBRANZA_A_CUENTA = "COBRANZA";
export const CLASE_DEL_CREDITO_A_FAVOR = "CREDITO_A_FAVOR";
/** La seña de una reserva (0182; P-V3-1 = A): NUNCA se reparte ni se aplica como un saldo a favor cualquiera; solo la aplica su reserva (T5). */
export { CLASE_DE_LA_SENA };
export const ORDEN_DE_LA_COBRANZA = 1;
export const ORDEN_DEL_EXCEDENTE = 2;
/** La seña tiene su propio orden: así `anularCobranzaACuenta`, que solo mira 1 y 2, no la encuentra. Quién la anula o la devuelve es de la reserva (T7). */
export const ORDEN_DE_LA_SENA = 3;
/**
 * El origen del cargo por una seña devuelta: el id es el de la salida de caja que la devolvió. No es `caja.movimiento_de_dinero` porque ese origen es el de un cobro (la base exige que tenga sus
 * cobros y le da la jornada de su caja); este cargo cae en el día calendario, como el resto de la cuenta corriente (dueño 29/12).
 */
export const ORIGEN_DE_LA_DEVOLUCION_DE_LA_SENA = "reservas.devolucion_de_sena";
export const ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA = 4;
/** El origen del cargo por lo retenido de una seña: el id es el de la resolución (0312). */
export const ORIGEN_DE_LA_RETENCION_DE_LA_SENA = "reservas.retencion_de_sena";
export const ORDEN_DE_LA_RETENCION_DE_LA_SENA = 5;
/** A dónde va lo cobrado: a la deuda (lo que sobra queda a favor) o entero como seña, sin imputar. */
export type DestinoDelCobro = "A_DEUDA" | "SENA";
/** Los textos del espejo al anular: códigos, no textos que vea el cliente (el motivo queda en la auditoría). */
export const DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA = "ANULACION-DE-COBRANZA-A-CUENTA";

/**
 * Qué crédito se puede aplicar a mano a una deuda (CC-012 del dueño): SOLO el saldo a favor. La seña queda afuera (es de su reserva y no se usa para otra cosa mientras la reserva esté viva); la
 * cobranza ya nace imputada. Lista blanca: una clase nueva no se aplica hasta que alguien la sume acá.
 */
export function creditoAplicable(clase: string): boolean {
  return clase === CLASE_DEL_CREDITO_A_FAVOR;
}

/** Cuántas deudas se pueden marcar en un cobro. */
export const MAXIMO_DE_DEUDAS_MARCADAS = 50;

export type RepartoDeLaCobranza = Readonly<{
  /** A qué cargos y cuánto, lo más antiguo primero. Vacío si no hay deuda. */
  imputaciones: readonly ImputacionRepartida[];
  /** Σ de las imputaciones: el importe del asiento COBRANZA (cero si no hay deuda). */
  imputado: Importe;
  /** Lo que sobra: el importe del CREDITO_A_FAVOR (cero si cubre justo o no alcanza). */
  excedente: Importe;
}>;

/**
 * Reparte lo cobrado entre los cargos abiertos (CC-010 del dueño y 011): hasta lo adeudado, lo más antiguo primero (`repartirLoMasAntiguo`, la única regla del reparto); lo que sobra es el excedente.
 * `primero` son los cargos que quien paga marcó: se saldan en ese orden y el resto sigue lo más antiguo primero. Un marcado que no está entre los cargos abiertos (o repetido, o sin pendiente) rechaza
 * todo con `DEUDA_CAMBIO`: la plata no se corre en silencio a otra deuda.
 * Siempre `total = imputado + excedente`, en centavos enteros, sin redondeo. Un total no positivo o en otra moneda se rechaza.
 */
export function repartirLaCobranza(
  total: Importe,
  cargos: readonly CargoAbierto[],
): Resultado<RepartoDeLaCobranza, "IMPORTE_INVALIDO">;
export function repartirLaCobranza(
  total: Importe,
  cargos: readonly CargoAbierto[],
  primero: readonly string[],
): Resultado<RepartoDeLaCobranza, "IMPORTE_INVALIDO" | "DEUDA_CAMBIO">;
export function repartirLaCobranza(
  total: Importe,
  cargos: readonly CargoAbierto[],
  primero: readonly string[] = [],
): Resultado<RepartoDeLaCobranza, "IMPORTE_INVALIDO" | "DEUDA_CAMBIO"> {
  if (total.unidades <= 0n) return err("IMPORTE_INVALIDO");
  let deuda = importeCero(total.moneda);
  for (const cargo of cargos) {
    // Un cargo en otra moneda o con lo pendiente negativo es un dato roto: no se reparte con él.
    if (cargo.pendiente.moneda !== total.moneda || cargo.pendiente.unidades < 0n) {
      return err("IMPORTE_INVALIDO");
    }
    deuda = sumar(deuda, cargo.pendiente);
  }
  const marcados: CargoAbierto[] = [];
  const sinMarcar = new Map(cargos.map((c) => [c.id, c]));
  for (const id of primero) {
    const cargo = sinMarcar.get(id);
    if (cargo === undefined || cargo.pendiente.unidades === 0n) return err("DEUDA_CAMBIO");
    sinMarcar.delete(id);
    marcados.push(cargo);
  }
  // Stryker disable next-line EqualityOperator: equivalente, con deuda igual al total las dos ramas dan el mismo importe (lo prueba «justo 160 no deja excedente»).
  const imputado = deuda.unidades < total.unidades ? deuda : total;
  const excedente = restar(total, imputado);
  const imputaciones: ImputacionRepartida[] = [];
  let falta = imputado;
  for (const cargo of marcados) {
    if (falta.unidades === 0n) break;
    // Stryker disable next-line EqualityOperator: si son iguales, los dos importes valen lo mismo.
    const toma = cargo.pendiente.unidades < falta.unidades ? cargo.pendiente : falta;
    imputaciones.push({ cargoId: cargo.id, importe: toma });
    falta = restar(falta, toma);
  }
  // Stryker disable next-line ConditionalExpression,EqualityOperator: con cero por repartir la regla de abajo devolvería «importe inválido».
  if (falta.unidades > 0n) {
    const resto = repartirLoMasAntiguo([...sinMarcar.values()], falta);
    // Con `imputado` ≤ la deuda y todo en la misma moneda, el reparto no puede fallar: si falla, la regla cambió y no se sigue.
    // Stryker disable next-line ConditionalExpression,BlockStatement,StringLiteral,CallExpression: inalcanzable con las validaciones de arriba (imputado ≤ deuda, misma moneda, pendientes no negativos).
    if (!resto.ok) throw new Error(`invariante rota: el reparto falló (${resto.error})`);
    imputaciones.push(...resto.valor);
  }
  return ok({ imputaciones, imputado, excedente });
}

/**
 * ¿Lo que ya se asentó para un ingreso es de este destino? Repetir una clave con otro destino (la seña como cobranza, o al revés) no es «ya estaba»: es una clave reutilizada.
 */
export function esDelMismoDestino(
  destino: DestinoDelCobro,
  hecho: Readonly<{ deuda: boolean; sena: boolean }>,
): boolean {
  return destino === "SENA" ? hecho.sena && !hecho.deuda : hecho.deuda && !hecho.sena;
}

/** El mismo importe con el signo cambiado: en el libro, lo que cobra o queda a favor va en negativo. */
export const negativo = (importe: Importe): Importe => ({
  ...importe,
  unidades: -importe.unidades,
});

/**
 * La distribución por centro de costo del asiento COBRANZA: la de cada cargo, por lo que se le imputa (un cargo de ticket tiene un solo centro, su sucursal), juntada por centro y en signo −.
 * Lo que no se puede repartir sin inventar centavos se rechaza.
 */
export function distribucionDeLaCobranza(
  imputaciones: readonly ImputacionRepartida[],
  distribuciones: ReadonlyMap<string, readonly Reparto[]>,
  imputado: Importe,
): Resultado<readonly Reparto[], "DISTRIBUCION_INVALIDA"> {
  const renglones: Reparto[] = [];
  for (const i of imputaciones) {
    const pendientePorCentro = (distribuciones.get(i.cargoId) ?? []).map((r) => ({
      centroDeCosto: r.centroDeCosto,
      pendiente: r.importe,
    }));
    const parte = distribuirPorCentroDeCosto({
      importe: i.importe,
      imputaciones: [],
      pendientePorCentro,
    });
    if (!parte.ok) return err("DISTRIBUCION_INVALIDA");
    renglones.push(...parte.valor);
  }
  const juntos = distribuirPorCentroDeCosto({
    importe: imputado,
    imputaciones: renglones,
    pendientePorCentro: [],
  });
  if (!juntos.ok) return err("DISTRIBUCION_INVALIDA");
  // Stryker disable next-line StringLiteral: equivalente, `conSigno` niega con cualquier signo que no sea «+».
  return ok(conSigno(juntos.valor, "-"));
}

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_ASIENTO = "6c0e2b7a-91d4-4f3e-8a25-d7b40c19e6f1";
const ESPACIO_DE_LA_IMPUTACION = "e4b81f39-2a6c-4d05-9b72-58f1c3a0d7e4";
const ESPACIO_DE_LA_ANULACION = "1a93d6c4-7e5b-4f28-a0c1-b6e2f8d4359a";
const ESPACIO_DE_LA_APLICACION = "b75c02e8-3f19-4a6d-8e41-9d0a6c7b2f53";
const ESPACIO_DEL_INGRESO = "3d8f4a61-c25e-4b97-a3d0-71e9b5c84f2a";

/** La clave del ingreso de caja de la cobranza: derivada de la del pedido (otro espacio que la del pedido mismo, para que no choque con otra cosa que use la clave cruda). */
export const claveDelIngresoDeLaCobranza = (clave: string): string =>
  uuidV5DeLista(ESPACIO_DEL_INGRESO, [clave]);

/** La clave del asiento `orden` (1 = cobranza, 2 = excedente) del ingreso. */
export const claveDelAsientoDeLaCobranza = (ingresoId: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DEL_ASIENTO, [ingresoId, String(orden)]);

/**
 * La clave de la imputación de la cobranza a sus cargos. Lleva las deudas marcadas (en orden): la repetición de un pedido con otras marcadas no encuentra esta clave y se rechaza. Sin marcadas es la
 * misma clave de siempre.
 */
export const claveDeLaImputacionDeLaCobranzaACuenta = (
  ingresoId: string,
  primero: readonly string[] = [],
): string => uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION, [ingresoId, ...primero]);

/** La clave del espejo del asiento `orden` al anular la cobranza con el pedido `clave`. */
export const claveDeLaAnulacionDeLaCobranzaACuenta = (clave: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_ANULACION, [clave, String(orden)]);

/** La clave de la imputación del cargo de una devolución contra su seña. */
export const claveDeLaImputacionDeLaDevolucionDeSena = (movimientoId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION, [movimientoId, "DEVOLUCION_DE_SENA"]);

/** La clave de la imputación del cargo de una retención contra su seña. */
export const claveDeLaImputacionDeLaRetencionDeSena = (resolucionId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION, [resolucionId, "PENALIDAD_DE_RESERVA"]);

/** La clave de una aplicación (o de deshacerla) del saldo a favor: derivada de la clave del pedido. */
export const claveDeLaAplicacion = (clave: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_APLICACION, [clave]);

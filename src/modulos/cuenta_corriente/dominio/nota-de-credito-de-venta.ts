import { importeCero, restar, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * La nota de crédito de una venta a cuenta corriente (C1; dueño, 17/12/2026, DEC-CCL-020): cuando ARCA AUTORIZA una nota de crédito que corrige la factura de un ticket cargado a la cuenta del cliente, baja lo que el
 * cliente debe de ESE ticket por el importe de la nota, con registro; si la nota supera lo que falta cobrar del ticket, la diferencia queda como SALDO A FAVOR registrado (nunca una deuda negativa implícita).
 * En el libro son hasta dos asientos con el ORIGEN de la nota (el comprobante):
 *   · orden 1, NOTA_DE_CREDITO_DE_VENTA (−) por lo que se imputa al cargo del ticket (solo si hay algo pendiente);
 *   · orden 2, CREDITO_A_FAVOR (−) por el excedente, sin imputar (se aplica a mano, CC-012; el molde de la cobranza a cuenta, DEC-CCL-012).
 * Puro: sin reloj ni azar. Las claves salen del comprobante: un reintento (o un webhook doble) repite las mismas y el libro devuelve lo hecho.
 */
export const ORIGEN_DE_LA_NOTA_DE_CREDITO_DE_VENTA = "fiscal.comprobante";
export const CLASE_DE_LA_NOTA_DE_CREDITO_DE_VENTA = "NOTA_DE_CREDITO_DE_VENTA";
export const ORDEN_DE_LA_NOTA_IMPUTADA = 1;
export const ORDEN_DEL_EXCEDENTE_DE_LA_NOTA = 2;

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DE_LA_NOTA = "5b8e2f41-93c7-4a60-b1d8-6e0a47c3f952";
const ESPACIO_DE_LA_IMPUTACION_DE_LA_NOTA = "d14a7c90-2e65-4b3f-8a19-0c7e5b2d63f4";
const ESPACIO_DEL_EXCEDENTE_DE_LA_NOTA = "81f3b6d2-c409-4e57-a2b0-9d5e1c84a736";

export const claveDeLaNotaImputada = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_NOTA, [comprobanteId]);
export const claveDeLaImputacionDeLaNota = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DE_LA_IMPUTACION_DE_LA_NOTA, [comprobanteId]);
export const claveDelExcedenteDeLaNota = (comprobanteId: string): string =>
  uuidV5DeLista(ESPACIO_DEL_EXCEDENTE_DE_LA_NOTA, [comprobanteId]);

export type RepartoDeLaNota = Readonly<{
  /** Lo que baja la deuda del ticket: el importe del asiento NOTA_DE_CREDITO_DE_VENTA (cero si no queda nada por cobrar). */
  imputado: Importe;
  /** Lo que sobra: el importe del CREDITO_A_FAVOR (cero si la nota no supera lo pendiente). */
  excedente: Importe;
}>;

/**
 * Reparte el importe de la nota entre lo que falta cobrar del ticket y el saldo a favor: `imputado = min(nota, pendiente)` y `excedente = nota − imputado`. Siempre `nota = imputado + excedente`, en centavos
 * enteros, sin redondeo. Una nota no positiva, un pendiente negativo o monedas distintas se rechazan (dato roto: no se reparte con él).
 */
export function repartirLaNotaDeCredito(
  nota: Importe,
  pendienteDelTicket: Importe,
): Resultado<RepartoDeLaNota, "IMPORTE_INVALIDO"> {
  if (nota.unidades <= 0n) return err("IMPORTE_INVALIDO");
  if (pendienteDelTicket.moneda !== nota.moneda || pendienteDelTicket.unidades < 0n) {
    return err("IMPORTE_INVALIDO");
  }
  // Stryker disable next-line EqualityOperator: con la nota igual a lo pendiente da lo mismo cuál de los dos importes se elige (valen igual).
  const imputado = pendienteDelTicket.unidades < nota.unidades ? pendienteDelTicket : nota;
  return ok({
    // Stryker disable next-line ConditionalExpression: un pendiente en cero y `importeCero` son el mismo importe; solo cambia el objeto, no el valor.
    imputado: imputado.unidades === 0n ? importeCero(nota.moneda) : imputado,
    excedente: restar(nota, imputado),
  });
}

/**
 * Cuánto de la nota se asigna a la CUENTA del cliente (C1; dueño y Padre, 17/12/2026): lo menor entre (a) el importe de la nota, (b) lo que el ticket cargó a cuenta corriente menos lo que otras notas
 * ya le asignaron (la parte pagada por otros medios NO se toca acá: esa plata sale por «devolver») y (c) lo que la factura tiene acreditado en firme menos lo ya devuelto con respaldo y lo ya asignado
 * (la misma nota no puede respaldar una devolución Y bajar la deuda). Nunca negativo. Importes exactos, misma moneda. Regla única con Caja: `devuelto con respaldo + asignado a cuenta ≤ acreditado en firme`.
 * Chequeo: `nota-de-credito-de-venta.test.ts`.
 */
export function asignableALaCuenta(
  d: Readonly<{
    nota: Importe;
    importeDelCargo: Importe;
    yaAsignadoDelTicket: Importe;
    acreditadoFirme: Importe;
    devueltoConRespaldo: Importe;
  }>,
): Importe {
  const cero = importeCero(d.nota.moneda);
  const hastaElCargo = restar(d.importeDelCargo, d.yaAsignadoDelTicket);
  const hastaLoAcreditado = restar(
    d.acreditadoFirme,
    sumar(d.devueltoConRespaldo, d.yaAsignadoDelTicket),
  );
  let asignable = d.nota;
  // Stryker disable next-line EqualityOperator: con un tope igual a lo asignable da lo mismo cuál de los dos se elige (valen igual).
  if (hastaElCargo.unidades < asignable.unidades) asignable = hastaElCargo;
  // Stryker disable next-line EqualityOperator: con un tope igual a lo asignable da lo mismo cuál de los dos se elige (valen igual).
  if (hastaLoAcreditado.unidades < asignable.unidades) asignable = hastaLoAcreditado;
  // Stryker disable next-line EqualityOperator: con cero da lo mismo devolver `cero` que el importe en cero (valen igual).
  return asignable.unidades < 0n ? cero : asignable;
}

/**
 * Cuánto de la nota se asigna a la CUENTA del cliente cuando corrige una FACTURA emitida a mano y cargada a cuenta (B; DEC-CCL-022): lo menor entre el importe de la nota y lo que la factura cargó menos lo que otras
 * notas ya le asignaron. Toda la factura está en la cuenta (no hay «otros medios» como en un ticket), así que las notas de una factura nunca asignan más que su total. Nunca negativo. Importes exactos, misma moneda.
 * Chequeo: `nota-de-credito-de-venta.test.ts`.
 */
export function asignableALaFactura(
  d: Readonly<{ nota: Importe; importeDelCargo: Importe; yaAsignadoDeLaFactura: Importe }>,
): Importe {
  const hastaElCargo = restar(d.importeDelCargo, d.yaAsignadoDeLaFactura);
  // Stryker disable next-line EqualityOperator: con un tope igual a la nota da lo mismo cuál de los dos se elige (valen igual).
  const asignable = hastaElCargo.unidades < d.nota.unidades ? hastaElCargo : d.nota;
  // Stryker disable next-line EqualityOperator: con cero da lo mismo devolver `cero` que el importe en cero (valen igual).
  return asignable.unidades < 0n ? importeCero(d.nota.moneda) : asignable;
}

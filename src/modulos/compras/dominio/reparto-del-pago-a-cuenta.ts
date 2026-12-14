import { exactoDeImporte } from "../../../primitivas/dinero/monto-exacto";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { prorratearConSobranteAlPrimero } from "../../../primitivas/dinero/prorrateo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { textoDeImporte } from "./decimal";
import { ORDEN_DEL_PAGO_A_CUENTA, ordenDeLaRetencion } from "./pago-a-cuenta";

/**
 * El REPARTO de un pago a cuenta entre las facturas (Compras CP-2a): cuánto de lo cancelado (transferido + retenciones) va a cada factura, de qué asiento sale y cuánto queda a favor. Cálculo puro de
 * dinero: centavos enteros (`bigint`), sin reloj ni azar, nunca `number`.
 *
 * Retención PROPORCIONAL (DEC-COM-176, dueño, 14/12/2026, «Proporcional»): cuando un pago cubre varias facturas, cada retención se reparte proporcional a lo que ESTE pago imputa a cada factura
 * (`prorratearConSobranteAlPrimero`: el piso en centavos para cada factura y el sobrante del redondeo a la primera, la regla del dueño del 21/11/2026 para los repartos internos y la de la maqueta
 * aprobada: «el redondeo, a la primera»; la suma siempre igual a la retención). Cada retención por separado (cada certificado queda repartido igual). Lo transferido de cada
 * factura es lo que le falta para llegar a lo imputado. Previene: que la retención de un pago caiga entera en las últimas facturas (la regla anterior, «en orden»).
 */
export type CargoParaElReparto = Readonly<{
  comprobanteId: string;
  /** Lo pendiente del cargo leído bajo bloqueo (centavos); cero si ya está saldado o anulado. */
  pendiente: bigint;
  /** Lo que se pidió imputar a esta factura (centavos, mayor que cero). */
  pedido: bigint;
}>;
export type AsignacionDelPago = Readonly<{
  /** El orden del asiento que paga (1 = lo transferido; 10 + n = la retención n). */
  orden: number;
  comprobanteId: string;
  importe: bigint;
}>;
export type RepartoDelPago = Readonly<{
  /** Lo imputado a cada factura (después de topar con lo pendiente), en el orden pedido; sin las que quedaron en cero. */
  imputado: readonly Readonly<{ comprobanteId: string; importe: bigint }>[];
  /** Lo transferido que se imputa (asiento orden 1; cero si no hay). */
  delPago: bigint;
  /** El excedente de lo transferido que queda a favor (asiento orden 2; cero si no hay). */
  excedente: bigint;
  /** Lo que queda sin imputar de las retenciones (cero salvo que las retenciones superen lo imputable). */
  retencionAbierta: bigint;
  /** De qué asiento sale cada importe imputado a cada factura: por factura, primero lo transferido y después cada retención. */
  asignaciones: readonly AsignacionDelPago[];
}>;
export type ErrorDeReparto = "IMPUTACIONES_EXCEDEN_LO_CANCELADO";

const comoImporte = (centavos: bigint) => importeDesdeTexto(ARS, textoDeImporte(centavos));

/** `total` repartido proporcional a `pesos` (centavos), con el sobrante del redondeo a la primera (la primitiva: una regla, un lugar). */
function proporcional(total: bigint, pesos: readonly bigint[]): bigint[] {
  return prorratearConSobranteAlPrimero(
    comoImporte(total),
    pesos.map((p) => exactoDeImporte(comoImporte(p))),
  ).map((parte) => parte.unidades);
}

/**
 * Reparte lo cancelado entre las facturas. Cada factura se imputa hasta lo pendiente (lo que pide, topado con lo pendiente); lo imputado no puede pasar de lo cancelado. El excedente se descuenta
 * primero de lo transferido: un cobro de más del proveedor es plata que se le pagó, no una retención. Si las retenciones superan lo imputable, quedan abiertas las ÚLTIMAS (la parte imputable se
 * toma en el orden en que se cargaron). Imputar más de lo que se cancela es un error: ese pedido está mal y no se completa solo.
 */
export function repartirElPagoACuenta(
  entrada: Readonly<{
    transferido: bigint;
    retenciones: readonly bigint[];
    cargos: readonly CargoParaElReparto[];
  }>,
): Resultado<RepartoDelPago, ErrorDeReparto> {
  const totalRetenido = entrada.retenciones.reduce((a, r) => a + r, 0n);
  const cancelado = entrada.transferido + totalRetenido;
  const pedidoTotal = entrada.cargos.reduce((a, c) => a + c.pedido, 0n);
  if (pedidoTotal > cancelado) return err("IMPUTACIONES_EXCEDEN_LO_CANCELADO");
  const imputado = entrada.cargos
    .map((c) => ({
      comprobanteId: c.comprobanteId,
      // Stryker disable next-line EqualityOperator: es un mínimo; con los dos iguales da lo mismo cuál se toma.
      importe: c.pedido < c.pendiente ? c.pedido : c.pendiente,
    }))
    .filter((c) => c.importe > 0n);
  const totalImputado = imputado.reduce((a, c) => a + c.importe, 0n);
  const sobra = cancelado - totalImputado;
  // Stryker disable next-line EqualityOperator: es un mínimo; con los dos iguales da lo mismo cuál se toma.
  const excedente = sobra < entrada.transferido ? sobra : entrada.transferido;
  const delPago = entrada.transferido - excedente;
  const retencionAbierta = sobra - excedente;

  // Lo imputable de cada retención, en orden; lo que no entra queda abierto. El tope es lo imputado: si queda retención abierta, todo lo transferido fue excedente (`delPago` es cero) y las
  // retenciones cubren todo lo imputado; si no queda, las retenciones suman exactamente lo imputado menos `delPago` y ninguna se recorta.
  let resta = totalImputado;
  const imputables = entrada.retenciones.map((r) => {
    // Stryker disable next-line EqualityOperator: es un mínimo; con los dos iguales da lo mismo cuál se toma.
    const toma = r < resta ? r : resta;
    resta -= toma;
    return toma;
  });

  // Cada retención, proporcional a lo imputado a cada factura: `partes[j][k]` es lo de la retención j en la factura k.
  const pesos = imputado.map((f) => f.importe);
  const partes = imputables.map((r) => proporcional(r, pesos));
  corregirLosTopes(partes, pesos);

  const asignaciones: AsignacionDelPago[] = [];
  for (const [k, factura] of imputado.entries()) {
    const retenido = partes.reduce((a, parte) => a + celda(parte, k), 0n);
    const transferido = factura.importe - retenido;
    if (transferido > 0n) {
      asignaciones.push({
        orden: ORDEN_DEL_PAGO_A_CUENTA,
        comprobanteId: factura.comprobanteId,
        importe: transferido,
      });
    }
    for (const [j, parte] of partes.entries()) {
      const importe = celda(parte, k);
      if (importe > 0n) {
        asignaciones.push({
          orden: ordenDeLaRetencion(j + 1),
          comprobanteId: factura.comprobanteId,
          importe,
        });
      }
    }
  }
  return ok({ imputado, delPago, excedente, retencionAbierta, asignaciones });
}

/** La celda `k` de una fila del reparto (siempre existe: las filas tienen una celda por factura). */
const celda = (fila: readonly bigint[], k: number): bigint => fila[k] as bigint;

/**
 * El redondeo puede dejar a una factura con más retención que lo imputado (el sobrante de cada retención va a la primera, así que pasa cuando casi todo el pago es retención). Lo que sobra se
 * corre de a un centavo a la primera factura con lugar, empezando por la ÚLTIMA retención. La suma de cada retención no cambia y, como lo retenido no pasa de lo imputado en total, siempre hay
 * una factura con lugar. Modifica `partes` en el lugar.
 */
function corregirLosTopes(partes: bigint[][], topes: readonly bigint[]): void {
  const retenidoEn = (k: number): bigint => partes.reduce((a, parte) => a + celda(parte, k), 0n);
  for (const [k, tope] of topes.entries()) {
    for (const parte of [...partes].reverse()) {
      while (retenidoEn(k) > tope && celda(parte, k) > 0n) {
        const destino = topes.findIndex((t, d) => retenidoEn(d) < t);
        parte[k] = celda(parte, k) - 1n;
        parte[destino] = celda(parte, destino) + 1n;
      }
    }
  }
}

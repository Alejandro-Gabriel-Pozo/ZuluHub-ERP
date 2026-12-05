import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte } from "./decimal";
import { leerElRepartoPorSucursal, type PorcentajeDelAnticipo } from "./pago-a-cuenta";
import { motivoDeAnulacionDesdeTexto } from "./registrar-compra";

/**
 * EL AJUSTE MANUAL DEL SALDO DE UN PROVEEDOR (Compras CP-5; decisión del dueño del 04/12/2026). Un asiento `AJUSTE_DE_SALDO` (±) del libro de saldos a nombre del proveedor: «Debemos más» (+) o «Debemos menos» (−), con motivo
 * SIEMPRE obligatorio, sin caja y sin imputar contra ninguna factura. Se repartirá por sucursal con la misma regla que un gasto y un anticipo (porcentaje a mano, suma 100, el sobrante de centavos a la primera); sin reparto queda
 * «sin sucursal». No se borra ni se edita: se ANULA con el asiento espejo del libro (una sola vez, la impone la base) y corregir es anular y cargar otro. Puro: sin reloj ni azar, todo en centavos enteros (`bigint`).
 *
 * El id del asiento es determinista a partir de la clave de idempotencia del pedido: repetir el mismo pedido (doble clic, reintento) devuelve lo hecho y el libro no duplica (la huella del pedido la calcula el libro con el asiento entero).
 */
export const ORIGEN_DEL_AJUSTE_DE_SALDO = "compras.ajuste_de_saldo";
export const CLASE_DEL_AJUSTE_DE_SALDO = "AJUSTE_DE_SALDO";
/** «Debemos más» suma a lo que se debe (importe +); «Debemos menos» lo reduce (importe −). */
export const DIRECCIONES_DEL_AJUSTE = ["DEBEMOS_MAS", "DEBEMOS_MENOS"] as const;
export type DireccionDelAjuste = (typeof DIRECCIONES_DEL_AJUSTE)[number];

/** El tope de un asiento del libro en centavos (999.999.999,99): un ajuste no lo pasa (la base lo exige igual: `asiento_de_saldo_importe_tope_ck`). */
const TOPE_DEL_IMPORTE_DEL_LIBRO = 99_999_999_999n;

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DEL_AJUSTE = "7b7aa9bf-52e1-4473-ab07-d655442dc258";
const ESPACIO_DEL_ESPEJO_DEL_AJUSTE = "5228eb70-00a9-4a7b-8b80-231e34f0cff3";

/** El origen y la clave del asiento del ajuste: los dos salen de la clave del pedido (el libro repite lo hecho con la misma clave y la misma huella). */
export const idDelAjusteDeSaldo = (clave: string): string =>
  uuidV5DeLista(ESPACIO_DEL_AJUSTE, [clave]);
/** La clave del espejo de un ajuste: derivada de la clave del pedido de anular, así que repetir el mismo pedido da la misma. */
export const claveDelEspejoDelAjuste = (clave: string): string =>
  uuidV5DeLista(ESPACIO_DEL_ESPEJO_DEL_AJUSTE, [clave]);

export type ErrorDeAjusteDeSaldo = "AJUSTE_INVALIDO" | "MOTIVO_REQUERIDO";

export type AjustePedido = Readonly<{
  direccion: DireccionDelAjuste;
  /** El importe en centavos, mayor que cero (el sentido lo da la dirección). */
  importe: bigint;
  motivo: string;
  /** El reparto a mano por sucursal ya validado y en el orden del libro; `null` = «sin sucursal». */
  porcentajes: readonly PorcentajeDelAnticipo[] | null;
}>;

const comoObjeto = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/**
 * Lee el pedido de un ajuste con lista de permitidos: la dirección es una de las dos, el importe un texto decimal mayor que cero que cabe en un asiento, el motivo obligatorio (una línea, con una letra, como el de toda anulación)
 * y el reparto, si viene, el de un gasto. Todo lo demás se rechaza (`AJUSTE_INVALIDO`); un motivo vacío o inválido es `MOTIVO_REQUERIDO`.
 */
export function leerAjusteDeSaldo(valor: unknown): Resultado<AjustePedido, ErrorDeAjusteDeSaldo> {
  const p = comoObjeto(valor);
  const direccion = p["direccion"];
  if (!DIRECCIONES_DEL_AJUSTE.some((d) => d === direccion)) return err("AJUSTE_INVALIDO");
  const importe = typeof p["importe"] === "string" ? leerImporte(p["importe"]) : null;
  if (importe === null || importe <= 0n || importe > TOPE_DEL_IMPORTE_DEL_LIBRO) {
    return err("AJUSTE_INVALIDO");
  }
  const motivo = motivoDeAnulacionDesdeTexto(p["motivo"]);
  if (!motivo.ok) return motivo;
  const reparto = p["reparto"];
  let porcentajes: readonly PorcentajeDelAnticipo[] | null = null;
  if (reparto !== undefined && reparto !== null) {
    const leido = leerElRepartoPorSucursal(reparto);
    if (!leido.ok) return err("AJUSTE_INVALIDO");
    porcentajes = leido.valor;
  }
  return ok({
    direccion: direccion as DireccionDelAjuste,
    importe,
    motivo: motivo.valor,
    porcentajes,
  });
}

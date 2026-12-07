import { uuidV5DeLista } from "../../../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Aplicar un saldo a favor del proveedor (un anticipo, el excedente de un pago o una retención que quedó abierta) contra una factura o un gasto (Compras CP-2a-2; decisión D6 del dueño: la elige una PERSONA, nunca es
 * automático ni va dentro del alta). Puro: sin reloj ni azar; todo en centavos enteros (`bigint`).
 *
 * El importe se toma de los asientos abiertos del pago EN ORDEN (primero el crédito, después las retenciones): una aplicación puede tocar varios. Lo que se pide no puede pasar de lo que queda abierto ni de lo pendiente
 * de la factura (el tope lo impone además la base). Deshacer toma de lo aplicado en el mismo orden.
 */
export type AsientoAbierto = Readonly<{ orden: number; disponible: bigint }>;
export type TramoDeAplicacion = Readonly<{ orden: number; importe: bigint }>;
export type ErrorDeAplicacion =
  "APLICACION_EXCEDE_LO_DISPONIBLE" | "IMPORTE_DE_APLICACION_INVALIDO";

/** Reparte `importe` entre los asientos, en el orden dado, sin pasar lo disponible de cada uno ni lo pendiente del cargo; lo que no cabe es error (no se completa solo). */
export function repartirLaAplicacion(
  entrada: Readonly<{
    importe: bigint;
    asientos: readonly AsientoAbierto[];
    pendienteDelCargo: bigint;
  }>,
): Resultado<readonly TramoDeAplicacion[], ErrorDeAplicacion> {
  if (entrada.importe <= 0n) return err("IMPORTE_DE_APLICACION_INVALIDO");
  const abiertos = entrada.asientos.filter((a) => a.disponible > 0n);
  const total = abiertos.reduce((suma, a) => suma + a.disponible, 0n);
  if (entrada.importe > total || entrada.importe > entrada.pendienteDelCargo) {
    return err("APLICACION_EXCEDE_LO_DISPONIBLE");
  }
  const tramos: TramoDeAplicacion[] = [];
  let falta = entrada.importe;
  for (const a of abiertos) {
    if (falta === 0n) break;
    const toma = a.disponible < falta ? a.disponible : falta;
    tramos.push({ orden: a.orden, importe: toma });
    falta -= toma;
  }
  return ok(tramos);
}

/** Lo que se deshace de lo aplicado, en el mismo orden: `null` es todo; un importe mayor que lo aplicado es error. */
export function repartirLoDeshecho(
  entrada: Readonly<{ importe: bigint | null; aplicados: readonly AsientoAbierto[] }>,
): Resultado<readonly TramoDeAplicacion[], ErrorDeAplicacion> {
  const aplicados = entrada.aplicados.filter((a) => a.disponible > 0n);
  const total = aplicados.reduce((suma, a) => suma + a.disponible, 0n);
  const pedido = entrada.importe ?? total;
  if (pedido <= 0n) return err("IMPORTE_DE_APLICACION_INVALIDO");
  if (pedido > total) return err("APLICACION_EXCEDE_LO_DISPONIBLE");
  const tramos: TramoDeAplicacion[] = [];
  let falta = pedido;
  for (const a of aplicados) {
    if (falta === 0n) break;
    const toma = a.disponible < falta ? a.disponible : falta;
    tramos.push({ orden: a.orden, importe: toma });
    falta -= toma;
  }
  return ok(tramos);
}

// Los espacios de nombres son fijos: cambiar uno reescribiría la identidad de lo ya asentado.
const ESPACIO_DE_LA_APLICACION = "8c1d4e62-5a97-4b30-9e2f-6d0b7a3c1f84";
const ESPACIO_DE_LA_DESAPLICACION = "2e9a6b15-c803-4d47-b1f6-a5d70c8e3b92";

/** La clave del libro de lo que una aplicación toma del asiento `orden`: derivada de la clave del pedido, así que repetirlo repite la misma y el libro devuelve lo hecho. */
export const claveDeLaAplicacion = (clave: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_APLICACION, [clave, String(orden)]);
export const claveDeLaDesaplicacion = (clave: string, orden: number): string =>
  uuidV5DeLista(ESPACIO_DE_LA_DESAPLICACION, [clave, String(orden)]);

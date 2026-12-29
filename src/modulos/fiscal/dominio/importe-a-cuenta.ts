import { type Importe } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Cuánto de una factura va a la cuenta corriente del cliente (0276). Sin declararlo va el total; declarado, es más que cero y no pasa el total, y solo en una factura que de verdad se carga: de un origen de
 * esta lista, con «cuenta corriente» tildada y un cliente del directorio. La base lo vuelve a exigir (`comprobante_importe_a_cuenta_ck`).
 */
export const ORIGENES_QUE_SE_CARGAN: readonly string[] = ["MANUAL", "ESTADIA"];

/** Lo que se guarda: `null` es «el total» (también si se declaró exactamente el total). Las notas no lo llevan. */
export function importeACuentaAGuardar(
  pedido: Readonly<{
    clase: string;
    entrada: Readonly<{ clave: string; importeACuenta?: Importe; receptorParteId?: string }>;
  }>,
  origenTipo: string,
  contenido: Readonly<{ condicionDeVenta: readonly string[]; total: Importe }>,
): Resultado<Importe | null, "IMPORTE_A_CUENTA_INVALIDO"> {
  const declarado = pedido.entrada.importeACuenta;
  if (declarado === undefined) return ok(null);
  const seCarga =
    pedido.clase === "FACTURA" &&
    pedido.entrada.receptorParteId !== undefined &&
    ORIGENES_QUE_SE_CARGAN.includes(origenTipo) &&
    contenido.condicionDeVenta.includes("CUENTA_CORRIENTE");
  const enRango =
    declarado.moneda === contenido.total.moneda &&
    declarado.unidades > 0n &&
    declarado.unidades <= contenido.total.unidades;
  if (!seCarga || !enRango) return err("IMPORTE_A_CUENTA_INVALIDO");
  return ok(declarado.unidades === contenido.total.unidades ? null : declarado);
}

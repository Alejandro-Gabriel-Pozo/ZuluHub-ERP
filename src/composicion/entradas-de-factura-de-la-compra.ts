import { z } from "zod";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import {
  aFacturaWeb,
  formaDeFactura,
  type FacturaWebDeRegistrarCompra,
} from "./entradas-de-comprar";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Cargar factura» sobre una compra ya recibida: la clave del envío (la idempotencia), la compra y la factura (la de «Nueva compra», con sus líneas apuntando a los renglones). Lista de permitidos: la empresa, la
 * persona, la sucursal y el proveedor NO se leen del pedido. Importes como TEXTO decimal. Chequeo: `entradas-de-factura-de-la-compra.test.ts`.
 */
const forma = z.strictObject({
  clave: identificador,
  recepcionId: identificador,
  factura: formaDeFactura,
});

export type EntradaWebDeCargarLaFactura = Readonly<{
  clave: string;
  recepcionId: string;
  factura: FacturaWebDeRegistrarCompra;
}>;

export function entradaDeCargarLaFactura(
  crudo: unknown,
): Resultado<EntradaWebDeCargarLaFactura, ErrorDeEntrada> {
  const leida = leer(forma, crudo);
  if (!leida.ok) return leida;
  return ok({
    clave: leida.valor.clave,
    recepcionId: leida.valor.recepcionId,
    factura: aFacturaWeb(leida.valor.factura),
  });
}

/** Los avisos: la compra y las líneas que ya se escribieron (renglón, cantidad, precio y alícuota). Solo eso. */
const formaDeAvisos = z.strictObject({
  recepcionId: identificador,
  lineas: formaDeFactura.shape.lineas,
});

export function entradaDeAvisosDeLaFactura(crudo: unknown): Resultado<
  Readonly<{
    recepcionId: string;
    lineas: readonly Readonly<{
      renglon: number;
      cantidadFacturada: string;
      precioNeto: string;
      alicuota: string | null;
    }>[];
  }>,
  ErrorDeEntrada
> {
  const leida = leer(formaDeAvisos, crudo);
  if (!leida.ok) return leida;
  return ok({
    recepcionId: leida.valor.recepcionId,
    lineas: leida.valor.lineas.map((l) => ({
      renglon: l.renglon,
      cantidadFacturada: l.cantidadFacturada,
      precioNeto: l.precioNeto,
      alicuota: l.alicuota ?? null,
    })),
  });
}

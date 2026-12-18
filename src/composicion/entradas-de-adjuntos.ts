import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion";

/**
 * La frontera de la descarga de un adjunto de una factura: solo el id del adjunto (un UUID). El objetivo (de qué factura o pago es), la empresa y la persona NO se leen del pedido: el servidor saca el objetivo del adjunto mismo y
 * mira el permiso sobre ese objetivo real. Campos de más se rechazan. Chequeo: `adjuntos-de-factura-web.test.ts`.
 */
const formaDeDescargar = z.strictObject({ adjuntoId: identificador });

export function entradaDeDescargarAdjunto(
  crudo: unknown,
): Resultado<Readonly<{ adjuntoId: string }>, ErrorDeEntrada> {
  return leer(formaDeDescargar, crudo);
}

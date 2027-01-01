import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { identificador, leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de los adjuntos de una factura. Descargar: solo el id del adjunto (un UUID). El objetivo (de qué factura o pago es), la empresa y la persona NO se leen del pedido: el servidor saca el objetivo del adjunto mismo y
 * mira el permiso sobre ese objetivo real. Campos de más se rechazan. Chequeo: `adjuntos-de-factura-web.test.ts`.
 */
const formaDeDescargar = z.strictObject({ adjuntoId: identificador });

export function entradaDeDescargarAdjunto(
  crudo: unknown,
): Resultado<Readonly<{ adjuntoId: string }>, ErrorDeEntrada> {
  return leer(formaDeDescargar, crudo);
}

const formaDeDescargarRecibido = z.strictObject({
  respuestaId: identificador,
  adjuntoId: identificador,
});

export function entradaDeDescargarAdjuntoRecibido(
  crudo: unknown,
): Resultado<Readonly<{ respuestaId: string; adjuntoId: string }>, ErrorDeEntrada> {
  return leer(formaDeDescargarRecibido, crudo);
}

// Subir y anular: solo la forma. El conjunto permitido de tipo, tamaño, huella, nombre y motivo lo decide el dominio (una regla, un lugar); el objetivo y la persona no se leen del pedido.
const formaDePedir = z.strictObject({
  subidaId: identificador,
  nombre: z.string(),
  tipo: z.string(),
  tamanoEnBytes: z.number(),
  huellaSha256: z.string(),
});
const formaDeConfirmar = z.strictObject({ subidaId: identificador });
const formaDeAnular = z.strictObject({ adjuntoId: identificador, motivo: z.string() });

export function entradaDePedirSubida(crudo: unknown) {
  return leer(formaDePedir, crudo);
}
export function entradaDeConfirmarSubida(crudo: unknown) {
  return leer(formaDeConfirmar, crudo);
}
export function entradaDeAnularAdjunto(crudo: unknown) {
  return leer(formaDeAnular, crudo);
}

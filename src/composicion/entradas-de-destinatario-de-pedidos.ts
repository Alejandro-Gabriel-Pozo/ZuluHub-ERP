import { z } from "zod";
import type { Resultado } from "../primitivas/resultado/resultado";
import { leer, texto, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";

/**
 * La frontera de «Elegir a quién se piden los pagos»: de lo que manda el navegador a lo que recibe `configurarDestinatarioDePedidos`. Lista de permitidos: solo la dirección (`strictObject`); la empresa, quién
 * actúa y la versión los pone el servidor. Qué dirección es válida lo decide el dominio dentro del caso de uso (acá solo la forma: texto y no enorme).
 * Previene: que el navegador fije la empresa, la versión o quién la configuró. Chequeo: `entradas-de-destinatario-de-pedidos.test.ts`.
 */

const formaDeConfigurar = z.strictObject({ direccion: texto });

export function entradaDeConfigurarDestinatario(
  crudo: unknown,
): Resultado<Readonly<{ direccion: string }>, ErrorDeEntrada> {
  return leer(formaDeConfigurar, crudo);
}

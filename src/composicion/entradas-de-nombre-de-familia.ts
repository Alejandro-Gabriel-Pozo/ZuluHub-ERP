import { z } from "zod";
import { err, type Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * Las entradas de «Nueva familia» y «Renombrar» de una familia de productos: de lo que mandan los formularios a lo que aceptan `crearFamilia` y `editarFamilia`. Puras: sin base ni servidor.
 *
 * Lista de permitidos (`z.strictObject`: una clave de más rechaza el pedido entero; la empresa y la persona las pone el servidor, y no se puede mandar el estado, los interruptores ni el orden).
 * Esta capa dice si el dato tiene la FORMA pedida; qué es un nombre válido y que sea único por empresa lo decide el dominio. `claveDeCreacion` identifica UN intento de alta (la fija la página al
 * abrirse y viaja ligada a la acción): reenviar el mismo formulario es el mismo intento. `versionEsperada` es la de la familia que la persona vio. Previene: un pedido que trae la empresa del
 * navegador, o un doble toque que crea dos familias. Chequeo: `entradas-de-nombre-de-familia.test.ts`.
 */

type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

const FORMA_DE_CREAR = z.strictObject({ claveDeCreacion: identificador, nombre: texto });
const FORMA_DE_RENOMBRAR = z.strictObject({
  familiaId: identificador,
  versionEsperada: entero,
  nombre: texto,
});

export type PedidoDeCrearFamilia = z.output<typeof FORMA_DE_CREAR>;
export type PedidoDeRenombrarFamilia = z.output<typeof FORMA_DE_RENOMBRAR>;

function leido<T>(esquema: z.ZodType<T>, crudo: unknown): Pedido<T> {
  const forma = leer(esquema, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
}

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export const leerElPedidoDeCrearFamilia = (crudo: unknown): Pedido<PedidoDeCrearFamilia> =>
  leido(FORMA_DE_CREAR, crudo);
export const leerElPedidoDeRenombrarFamilia = (crudo: unknown): Pedido<PedidoDeRenombrarFamilia> =>
  leido(FORMA_DE_RENOMBRAR, crudo);

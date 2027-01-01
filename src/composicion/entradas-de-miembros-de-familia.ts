import { z } from "zod";
import { FORMAS_DE_LA_FAMILIA_EN_LA_CARTA } from "../capacidades/experiencia/vidriera/formas-de-familia";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { textoDeBusquedaDeProductoDesdeTexto } from "../primitivas/texto/termino-de-busqueda-de-producto";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * Las entradas de la ficha de una familia de productos: de lo que arma la página a lo que aceptan `editarFamilia` (los interruptores «Agrupar en la carta» y «Agrupar en el POS»),
 * `agregarProductoAFamilia` y `quitarProductoDeFamilia`, y la búsqueda de «Agregar producto». Puras: sin base ni servidor.
 *
 * Lista de permitidos (`z.strictObject`: una clave de más rechaza el pedido entero; la empresa y la persona las pone el servidor). Los interruptores son el ESTADO que se quiere (no alternan):
 * repetir el pedido es seguro (`yaEstaba`). `versionEsperada` es la de la FAMILIA que la persona vio (la liga la página con `.bind`). Previene: un pedido que alterna y el doble toque deshace lo
 * hecho, o uno que trae la empresa del navegador. Chequeo: `entradas-de-miembros-de-familia.test.ts`.
 */

type Pedido<T> = Resultado<T, "PEDIDO_INVALIDO">;

const leido = <T>(esquema: z.ZodType<T>, crudo: unknown): Pedido<T> => {
  const forma = leer(esquema, crudo);
  return forma.ok ? forma : err("PEDIDO_INVALIDO");
};

const FORMA_DE_LOS_INTERRUPTORES = z.strictObject({
  familiaId: identificador,
  versionEsperada: entero,
  agruparEnCarta: z.boolean(),
  agruparEnPos: z.boolean(),
  /** La forma de mostrarla en la carta (una de las tres); sin ella no cambia. */
  formaEnLaCarta: z.enum(FORMAS_DE_LA_FAMILIA_EN_LA_CARTA).optional(),
  /** «Mayor precio primero» (el estado que se quiere, no un alternar); sin él no cambia. */
  mayorPrecioPrimero: z.boolean().optional(),
});
const FORMA_DE_UN_MIEMBRO = z.strictObject({
  familiaId: identificador,
  productoId: identificador,
  versionEsperada: entero,
});
const FORMA_DEL_NOMBRE_EN_LA_FAMILIA = z.strictObject({
  familiaId: identificador,
  productoId: identificador,
  versionEsperada: entero,
  /** El nombre escrito, o `null` para dejar el nombre completo; su validez (largo, caracteres) la decide la primitiva dentro del caso de uso. */
  nombreEnLaFamilia: texto.nullable(),
});
const FORMA_DE_LA_BUSQUEDA = z.strictObject({
  familiaId: identificador,
  texto: texto,
  despues: z.string().max(400),
});

export type PedidoDeInterruptoresDeFamilia = z.output<typeof FORMA_DE_LOS_INTERRUPTORES>;
export type PedidoDeUnMiembroDeFamilia = z.output<typeof FORMA_DE_UN_MIEMBRO>;

export const leerElPedidoDeLosInterruptores = (
  crudo: unknown,
): Pedido<PedidoDeInterruptoresDeFamilia> => leido(FORMA_DE_LOS_INTERRUPTORES, crudo);
export type PedidoDelNombreEnLaFamilia = z.output<typeof FORMA_DEL_NOMBRE_EN_LA_FAMILIA>;
export const leerElPedidoDelNombreEnLaFamilia = (
  crudo: unknown,
): Pedido<PedidoDelNombreEnLaFamilia> => leido(FORMA_DEL_NOMBRE_EN_LA_FAMILIA, crudo);
export const leerElPedidoDeUnMiembro = (crudo: unknown): Pedido<PedidoDeUnMiembroDeFamilia> =>
  leido(FORMA_DE_UN_MIEMBRO, crudo);

/** La búsqueda de candidatos: la familia y, si el texto es un texto de búsqueda válido, el texto (`undefined` si está vacío: sin filtro) y la clave de la página (`""` es la primera); `consulta` es `null` si el texto no es válido (nada puede coincidir). */
export type BusquedaDeCandidatosDeFamilia = Readonly<{
  familiaId: string;
  consulta: Readonly<{ texto: string | undefined; despues: string }> | null;
}>;

export function leerLaBusquedaDeCandidatosDeFamilia(
  crudo: unknown,
): Pedido<BusquedaDeCandidatosDeFamilia> {
  const forma = leido(FORMA_DE_LA_BUSQUEDA, crudo);
  if (!forma.ok) return forma;
  const { familiaId, texto: escrito, despues } = forma.valor;
  const buscado = textoDeBusquedaDeProductoDesdeTexto(escrito);
  return ok({
    familiaId,
    consulta: buscado.ok ? { texto: buscado.valor ?? undefined, despues } : null,
  });
}

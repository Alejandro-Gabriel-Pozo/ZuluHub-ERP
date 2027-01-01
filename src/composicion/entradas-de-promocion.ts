import { z } from "zod";
import type { EntradaDeCrearConjunto, EntradaDeGuardarConjunto } from "../modulos/catalogo/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { entero, identificador, leer, texto } from "./entradas-de-facturacion-lectura";

/**
 * La entrada de «Nueva promoción» (E8-T10): de lo que manda la pantalla a lo que acepta `crearConjunto`. Pura: sin base ni servidor.
 *
 * Lista de permitidos (CLAUDE.md, «todo nace cerrado»): del pedido solo se leen las claves de este esquema; la empresa, la persona y el precio de la sucursal no viajan (los pone el
 * servidor), y un lugar de otro tipo o con una clave de más se rechaza entero. Los topes son de seguridad (el servidor vuelve a validar
 * todo contra la base y el dominio: 20 lugares, 50 platos por lista, 10 medidas, 20 opciones por plato). Los tres identificadores son la clave de idempotencia del alta: repetir el mismo
 * pedido devuelve la promoción ya creada. Chequeo: `test/web/entradas-de-promocion.test.ts`.
 */

const PLATO = z
  .object({
    productoId: identificador,
    varianteOpcionId: identificador.nullable(),
    opcionIds: z.array(identificador).max(20),
    medidas: z.array(identificador).max(10),
  })
  .strict();

const LUGAR = z.discriminatedUnion("tipo", [
  z
    .object({
      tipo: z.literal("FIJO"),
      cantidad: z.number(),
      productoId: identificador,
      varianteOpcionId: identificador.nullable(),
    })
    .strict(),
  z
    .object({
      tipo: z.literal("ELECCION_EN_SECCION"),
      cantidad: z.number(),
      seccionDeCartaId: identificador,
      platos: z.array(PLATO).max(50),
    })
    .strict(),
  // T10b (DEC-CAT-060): platos de varias secciones, sin sección. El servidor exige de 2 a 50 y dice cuál lugar no está completo.
  z
    .object({
      tipo: z.literal("ELECCION_EN_LISTA"),
      cantidad: z.number(),
      platos: z.array(PLATO).max(50),
    })
    .strict(),
]);

const FORMA_DEL_PEDIDO = z
  .object({
    id: identificador,
    precioId: identificador,
    versionId: identificador,
    nombre: texto,
    precio: texto,
    componentes: z.array(LUGAR).min(1).max(20),
  })
  .strict();

/** El pedido, o `"PEDIDO_INVALIDO"` si no tiene la forma pedida (sin decir cuál campo ni el valor recibido). */
export function leerElPedidoDePromocion(
  crudo: unknown,
): Resultado<EntradaDeCrearConjunto, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO, crudo);
  return forma.ok ? ok(forma.valor) : err("PEDIDO_INVALIDO");
}

/**
 * El pedido de «Editar» (E8-T10, PR-C2): una versión nueva del contenido de una promoción que ya existe. Mismas reglas de lista de permitidos que el alta: solo estas claves, los mismos lugares, y la
 * empresa y la persona no viajan. `versionEsperada` es la que la persona vio al abrir (el control de versión: con otra, el caso de uso rechaza) y `versionId` es el identificador de la versión nueva,
 * que genera la pantalla por intento (repetir el mismo envío no crea otra). `datos` (DEC-CAT-067) es el nombre y el precio como se ven en la pantalla, con lo que se vio al abrir (`nombreEsperado`, `precioIdEsperado`) como
 * control de versión de cada uno y un `precioId` por intento (la clave de la fila de precio nueva); sin `datos` solo se guarda el contenido. Chequeo: `test/web/entradas-de-guardar-promocion.test.ts`.
 */
const FORMA_DEL_PEDIDO_DE_GUARDAR = z
  .object({
    promocionId: identificador,
    versionId: identificador,
    versionEsperada: entero,
    componentes: z.array(LUGAR).min(1).max(20),
    datos: z
      .object({
        nombre: texto,
        nombreEsperado: texto,
        precio: texto,
        precioId: identificador,
        precioIdEsperado: identificador.nullable(),
      })
      .strict()
      .optional(),
  })
  .strict();

export function leerElPedidoDeGuardarPromocion(
  crudo: unknown,
): Resultado<EntradaDeGuardarConjunto, "PEDIDO_INVALIDO"> {
  const forma = leer(FORMA_DEL_PEDIDO_DE_GUARDAR, crudo);
  if (!forma.ok) return err("PEDIDO_INVALIDO");
  const { promocionId, versionId, versionEsperada, componentes, datos } = forma.valor;
  return ok({ productoId: promocionId, versionId, versionEsperada, componentes, datos });
}

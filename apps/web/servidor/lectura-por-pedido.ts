import "server-only";

import { cache } from "react";
import type { AlcanceDelHost } from "../../../src/capacidades/experiencia/puerta";

/**
 * Una lectura pública UNA sola vez por pedido: `generateMetadata` y la página piden lo mismo y Next no deduplica las lecturas a la base (solo `fetch`). `cache` de React guarda
 * la memoria DENTRO del pedido que se está armando (se descarta al terminar; fuera de un pedido, en una acción o en una ruta, no recuerda nada), así que no hay forma de que una
 * visita vea lo de otra: no es una caché entre pedidos y no se puede quedar vieja.
 *
 * La clave lleva el alcance ENTERO de la puerta (marca y dueño) además de la lectura y sus argumentos: dos hosts distintos jamás comparten una entrada. `puerta` es la resuelta
 * para el host del pedido, nunca un dato del navegador. Una lectura que falla guarda su fallo para el resto del pedido (se repite el mismo error, no se vuelve a pegar a la base).
 * Chequeo: `test/web/lecturas-por-pedido.test.ts`.
 */
const memoriaDelPedido = cache(() => new Map<string, Promise<unknown>>());

/** La clave de una lectura: el nombre de la lectura, el alcance de la puerta y sus argumentos, en un texto que no se puede confundir con otro. */
export function claveDeLectura(
  puerta: AlcanceDelHost,
  lectura: string,
  argumentos: readonly (string | boolean)[],
): string {
  return JSON.stringify([lectura, puerta.marcaId, puerta.duenio, ...argumentos]);
}

export function unaVezPorPedido<T>(
  puerta: AlcanceDelHost,
  lectura: string,
  argumentos: readonly (string | boolean)[],
  leer: () => Promise<T>,
): Promise<T> {
  const memoria = memoriaDelPedido();
  const clave = claveDeLectura(puerta, lectura, argumentos);
  const guardada = memoria.get(clave);
  if (guardada !== undefined) return guardada as Promise<T>;
  const nueva = leer();
  memoria.set(clave, nueva);
  return nueva;
}

import "server-only";

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { esIndexable, esNonceValido } from "../../../src/capacidades/experiencia/cabeceras";
import { pideAhorroDeDatos } from "../../../src/capacidades/experiencia/vidriera/modelos";
import {
  ENCABEZADO_DE_NONCE,
  duenioParaIndexar,
  hostDelPedido,
  type PuertaResuelta,
  type SuperficieServible,
} from "../../../src/capacidades/experiencia/puerta";
import { despliegueEsProduccion, resolverPuerta } from "./puerta";

/**
 * La puerta vista desde una página, un layout o una acción: resuelve el host del pedido OTRA VEZ (no se
 * confía en lo que decidió `proxy.ts`) y, si no es la superficie que se esperaba, responde como si la
 * página no existiera. `notFound()` desde un layout cae en la neutra de la raíz (`app/not-found.tsx`).
 */
export async function exigirPuerta(superficie: SuperficieServible): Promise<PuertaResuelta> {
  const puerta = await puertaOpcional(superficie);
  if (puerta === null) notFound();
  return puerta;
}

/**
 * Lo mismo sin cortar: `null` si el host no es de esa superficie. Para una ruta (`route.ts`) que arma ella misma su 404.
 * Una vez por pedido (`cache` de React vive solo dentro de UN pedido): `generateMetadata` y la página reciben el MISMO objeto de puerta, y así las lecturas de la carta y del portal
 * memorizadas por pedido (`servidor/vidriera.ts`, `servidor/portal-publico.ts`) no se repiten. Previene: la misma consulta dos veces por visita (medido el 14/12/2026 en el portal de HDN).
 */
export const puertaOpcional = cache(async function puertaOpcional(
  superficie: SuperficieServible,
): Promise<PuertaResuelta | null> {
  const estado = await resolverPuerta(hostDelPedido(await headers()));
  return estado.tipo === "RESUELTA" && estado.puerta.superficie === superficie
    ? estado.puerta
    : null;
});

/** El nonce que puso la puerta para este pedido; `null` si no vino o no tiene la forma de un nonce. */
export async function nonceDelPedido(): Promise<string | null> {
  const nonce = (await headers()).get(ENCABEZADO_DE_NONCE);
  return nonce !== null && esNonceValido(nonce) ? nonce : null;
}

/** ¿El pedido trae `Save-Data: on`? La carta se dibuja entonces como Lista (§4.4). */
export async function ahorroDeDatosDelPedido(): Promise<boolean> {
  return pideAhorroDeDatos((await headers()).get("save-data"));
}

/** ¿Se deja indexar lo que sirve esta puerta? La misma función que decide el encabezado `X-Robots-Tag` (`cabeceras.ts`): una sola regla. */
export const puertaEsIndexable = (puerta: PuertaResuelta): boolean =>
  esIndexable(puerta.superficie, despliegueEsProduccion(), duenioParaIndexar(puerta.duenio));

/** El `robots` de la etiqueta `<meta>` (respaldo del encabezado `X-Robots-Tag` de la puerta). */
export function robotsDe(puerta: PuertaResuelta): NonNullable<Metadata["robots"]> {
  const indexa = puertaEsIndexable(puerta);
  return { index: indexa, follow: indexa };
}

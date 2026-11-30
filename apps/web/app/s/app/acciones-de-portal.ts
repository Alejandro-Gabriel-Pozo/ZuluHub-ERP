"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { guardarElAspectoDelPortal } from "../../../servidor/portal";

// La acción de servidor del «Portal», expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así que lo que hace vive en
// `servidor/portal.ts`. Recibe el estado anterior que pasa `useActionState`. La clave del gesto (o el portal), la versión que se vio se ligan con `.bind` al armar la página: Next los cifra, no viajan en un
// campo. La empresa y la persona no viajan: las decide el servidor.

/** Guardar el aspecto: lo que la página ligó (el portal o su clave de creación, y la versión vista; `null` si el portal es nuevo) y el formulario. */
export async function guardarElAspectoDelPortalAccion(
  ligado: Readonly<{ portalId: string; versionEsperada: number | null }>,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return guardarElAspectoDelPortal(ligado, datos);
}

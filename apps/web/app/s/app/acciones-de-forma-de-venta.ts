"use server";

import type { ResultadoDeAccion } from "../../../servidor/acciones";
import { cambiarLaFormaDeVenta } from "../../../servidor/forma-de-venta";
import { porcionesDelFormulario } from "../../../ui/plantillas/catalogo/modelo-de-forma-de-venta";

// La acción de servidor de «Cómo se vende» de un producto (solo fracciones), expuesta a Next. Fina a propósito (ADR-015, punto 2): la directiva `"use server"` tiene que ser lo primero de este archivo, así
// que lo que hace vive en `servidor/forma-de-venta.ts`. Recibe el estado anterior que pasa `useActionState`. El producto y la versión que se vio los liga la página con `.bind` (Next los cifra, no viajan en
// un campo); la empresa y la persona las decide el servidor. Del formulario solo se toman las porciones marcadas, y el servidor las valida (lista de permitidos). Repetirla da el mismo estado: no duplica
// ni deshace.

export async function cambiarLaFormaDeVentaAccion(
  productoId: string,
  versionEsperada: number,
  previo: ResultadoDeAccion,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  void previo;
  return cambiarLaFormaDeVenta(productoId, versionEsperada, porcionesDelFormulario(datos));
}

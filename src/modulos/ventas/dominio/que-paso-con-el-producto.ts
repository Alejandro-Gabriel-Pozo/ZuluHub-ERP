/**
 * «QUÉ PASÓ CON EL PRODUCTO» de una línea anulada (dueño, 25/12/2026, DEC-IDE-015). UNA regla, acá:
 *  - con registro (`anulacion_posterior`, 0260): lo que eligió quien anuló; `NO_APLICA` (la parte de un plato compartido que sigue en cocina) no muestra nada;
 *  - sin registro y sin haber salido en una comanda (quitado sin enviar): no muestra nada, el producto no llegó a hacerse;
 *  - sin registro y ya enviado (anterior a 0260, o anulado por otro camino): «sin dato». No se inventa.
 */
export type QuePasoConElProducto = "VOLVIO_O_NO_SE_PREPARO" | "SE_PERDIO" | "SIN_DATO";

export function quePasoConElProducto(
  entrada: Readonly<{ destino: string | null; enviada: boolean }>,
): QuePasoConElProducto | null {
  if (entrada.destino === "VOLVIO_O_NO_SE_PREPARO" || entrada.destino === "SE_PERDIO") {
    return entrada.destino;
  }
  if (entrada.destino === "NO_APLICA") return null;
  return entrada.enviada ? "SIN_DATO" : null;
}

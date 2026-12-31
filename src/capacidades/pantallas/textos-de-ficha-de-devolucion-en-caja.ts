/**
 * Los textos de elegir la caja al anular un pago cuya caja ya cerró, para la ficha que use esa hoja. La operación la decidió el dueño (acta A-116); los textos son SUPUESTO (DEC-COM-300), para su hoja.
 */
const DE_LA_DEVOLUCION = {
  decidio: "dueño (la operación, A-116); textos SUPUESTO para su hoja (DEC-COM-300)",
  donde:
    "Pedernal-docs, acta A-116 grupo C punto 2; arquitectura/decisiones/registro/DEC-COM-300.json",
} as const;

export function textosDeLaDevolucionEnCaja(uso: string) {
  const texto = { usos: [uso], fuente: DE_LA_DEVOLUCION };
  return {
    "compras.pagos.devolver_elegir_caja": texto,
    "compras.pagos.devolver_sin_cajas": texto,
    "compras.pagos.devolver_otra_caja": texto,
    "compras.pagos.caja_donde_entra": texto,
  } as const;
}

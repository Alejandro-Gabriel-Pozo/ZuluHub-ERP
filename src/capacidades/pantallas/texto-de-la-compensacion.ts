/** La entrada de «Compensación» de la ficha de cuenta corriente (DEC-CCL-027), en su archivo para que la ficha no pase de 400 líneas. */
export const TEXTO_DE_LA_COMPENSACION = {
  "cuenta_corriente.movimiento.compensacion": {
    usos: [
      "apps/web/ui/plantillas/cuenta-corriente/modelo-de-cuenta-corriente.ts (tipo de movimiento)",
    ],
    fuente: {
      decidio: "el dueño, 23/12/2026: «si» a la palabra «Compensación» en la cuenta del cliente",
      donde: "arquitectura/decisiones/registro/DEC-CCL-027.json",
    },
  },
} as const;

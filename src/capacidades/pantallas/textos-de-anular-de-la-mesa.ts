/** «¿Qué pasó con el producto?» y sus dos respuestas (DEC-VEN-142), en su propio archivo para que `ficha-de-la-mesa.ts` no pase del tope de líneas. */
const FUENTE = {
  decidio: "el dueño, 25/12/2026 (plan B; DEC-VEN-142)",
  donde: "arquitectura/propuestas/plan-b-anulaciones/plan.md",
} as const;

export const TEXTOS_DE_ANULAR_DE_LA_MESA = {
  "comandas.texto.anulacion_que_paso": {
    usos: ["hoja de anular un ítem enviado (PantallaDeLaMesa.cliente.tsx)"],
    fuente: FUENTE,
  },
  "comandas.texto.anulacion_volvio": {
    usos: ["hoja de anular un ítem enviado (PantallaDeLaMesa.cliente.tsx)"],
    fuente: FUENTE,
  },
  "comandas.texto.anulacion_se_perdio": {
    usos: ["hoja de anular un ítem enviado (PantallaDeLaMesa.cliente.tsx)"],
    fuente: FUENTE,
  },
  "ventas.venta.cantidad": {
    usos: ["cantidad que se anula (hoja de anular un ítem enviado)"],
    fuente: {
      decidio: "el dueño, 09/11/2026 (aprobó la maqueta de la venta rápida; D115)",
      donde:
        "Pedernal-docs 10-ux-ui, maqueta venta-rapida-v4.html (hoja de producto, campo de cantidad)",
    },
  },
} as const;

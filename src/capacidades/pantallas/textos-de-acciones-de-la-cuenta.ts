import { SIN_CONSUMO } from "./textos-de-cerrar-sin-consumo";

/**
 * Lo que la ficha de la mesa suma sobre su cuenta: «Cerrar cuenta sin consumo» (DEC-SAL-021) y la precuenta (DEC-VEN-143), en su propio archivo para que `ficha-de-la-mesa.ts` no pase del tope de líneas.
 */
const FUENTE_DE_LA_PRECUENTA = {
  decidio: "el dueño, 25/12/2026 (dictó y aprobó los textos de la precuenta; DEC-VEN-143)",
  donde: "arquitectura/propuestas/precuenta/plan.md",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE_DE_LA_PRECUENTA }) as const;

export const ACCIONES_DE_LA_CUENTA = {
  archivos: [
    ...SIN_CONSUMO.archivos,
    "apps/web/ui/plantillas/salon/ImprimirCuenta.cliente.tsx",
    "apps/web/ui/plantillas/salon/useCuentaMostrada.cliente.tsx",
    "apps/web/ui/plantillas/salon/AgregarEnLaMesa.cliente.tsx",
  ],
  botones: [
    SIN_CONSUMO.boton,
    {
      id: "imprimir-cuenta",
      texto: "salon.texto.cuenta_imprimir_cuenta",
      hace: { envia: "impresiones.imprimir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "imprimir-toda-la-mesa",
      texto: "salon.texto.cuenta_toda_la_mesa",
      hace: { envia: "impresiones.imprimir" },
      sinPermiso: "AUSENTE",
    },
  ],
  textos: {
    ...SIN_CONSUMO.textos,
    "salon.texto.cuenta_imprimir_cuenta": de("botón de la cuenta abierta"),
    "salon.texto.cuenta_toda_la_mesa": de("botón en una mesa dividida"),
    "salon.texto.cuenta_cambio_desde_la_impresion": de("aviso en la pantalla de cobro"),
    "comandas.texto.imprimir_no_hay_impresoras": de("la precuenta sin impresora de tickets"),
  },
} as const;

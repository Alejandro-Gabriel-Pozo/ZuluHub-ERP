/** «Cerrar cuenta sin consumo» en la ficha de la mesa (DEC-SAL-021): sus archivos, su botón y sus textos, en su propio archivo para que `ficha-de-la-mesa.ts` no pase del tope de líneas. */
const FUENTE = {
  decidio: "el dueño, 24/12/2026 (hoja 8, punto 6 «6 A»: el permiso nuevo y los textos de la hoja)",
  donde:
    "Pedernal-docs: respuesta del dueño del 24/12/2026 transmitida por el orquestador (hoja 8, punto 6) y arquitectura/decisiones/registro/DEC-SAL-021.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
const DEL_ORQUESTADOR = {
  decidio:
    "SUPUESTO (DEC-SAL-026) del orquestador, 24/12/2026 (delegación de textos): para que el rechazo diga qué pasó y qué hacer (DEC-PAN-138); no estaba en la hoja 8",
  donde:
    "mensaje del orquestador a la sesión constructora, 24/12/2026; arquitectura/decisiones/registro/DEC-SAL-026.json",
} as const;

const ARCHIVOS = [
  "apps/web/ui/plantillas/salon/useCerrarSinConsumo.cliente.tsx",
  "apps/web/ui/plantillas/salon/HojaDeCerrarSinConsumo.cliente.tsx",
  "apps/web/ui/plantillas/salon/useUnaAccionALaVez.cliente.tsx",
] as const;

const BOTON = {
  id: "cerrar-sin-consumo",
  texto: "salon.texto.mesa_cerrar_sin_consumo",
  hace: { envia: "salon.cerrar_sin_consumo" },
  sinPermiso: "AUSENTE",
} as const;

const TEXTOS = {
  "salon.texto.mesa_cerrar_sin_consumo": de("botón de la cuenta y título de la confirmación"),
  "salon.texto.mesa_cerrar_sin_consumo_aviso": de("confirmación de cerrar sin consumo"),
  "salon.texto.mesa_cerrar_sin_cobrar": de("botón que confirma"),
  "salon.error.cuenta_cambio": {
    usos: ["rechazo de «Cerrar sin cobrar» cuando la cuenta cambió"],
    fuente: DEL_ORQUESTADOR,
  },
  // El agregado «Si no hay nada para cobrar, pedile a alguien con el permiso…» tampoco estaba en la hoja 8 (DEC-SAL-026).
  "salon.error.unico_plato_de_la_cuenta": {
    usos: ["rechazo de «Anular» el último plato de una cuenta dividida"],
    fuente: DEL_ORQUESTADOR,
  },
} as const;

export const SIN_CONSUMO = { archivos: ARCHIVOS, boton: BOTON, textos: TEXTOS } as const;

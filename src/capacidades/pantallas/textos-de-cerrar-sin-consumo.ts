/** «Cerrar cuenta sin consumo» en la ficha de la mesa (DEC-SAL-021): sus archivos, su botón y sus textos, en su propio archivo para que `ficha-de-la-mesa.ts` no pase del tope de líneas. */
const FUENTE = {
  decidio: "el dueño, 24/12/2026 (hoja 8, punto 6 «6 A»: el permiso nuevo y los textos de la hoja)",
  donde:
    "Pedernal-docs: respuesta del dueño del 24/12/2026 transmitida por el orquestador (hoja 8, punto 6) y arquitectura/decisiones/registro/DEC-SAL-021.json del repositorio de código",
} as const;
const de = (...usos: string[]) => ({ usos, fuente: FUENTE }) as const;
// Los dos textos de rechazo (la cuenta cambió; el agregado del «único plato») son SUPUESTO (DEC-SAL-026) aceptado por el orquestador, no del dueño: esta ficha solo declara textos con fuente del dueño.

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
  "salon.texto.mesa_parte_queda_sin_cobrar": de(
    "al anular la parte de un plato compartido y al cerrar sin consumo una cuenta que tiene una",
  ),
} as const;

export const SIN_CONSUMO = { archivos: ARCHIVOS, boton: BOTON, textos: TEXTOS } as const;

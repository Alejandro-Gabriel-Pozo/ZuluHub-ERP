/** De dónde salieron algunos textos de la ficha «Reserva»; el resto está en `ficha-de-reserva.ts`. */

export const FICHA_DESACTIVADA = {
  decidio:
    "SUPUESTO pendiente del OK del dueño, aceptado por su delegación de textos (fila 173 del DDD): DEC-RES-109",
  donde:
    "Pedernal-docs: por asentar; arquitectura/decisiones/registro/DEC-RES-109.json del repositorio de código",
} as const;
export const CONSUMOS = {
  decidio:
    "el dueño, 24 y 25/12/2026: el «sí o no» por estadía de cargar consumos a la habitación; recepción lo pasa a «no» y volver a «sí» pide un permiso delegable (DEC-RES-103 y 110)",
  donde:
    "Pedernal-docs: acta A-69; arquitectura/decisiones/registro/DEC-RES-110.json del repositorio de código",
} as const;
export const SIN_DOCUMENTO = {
  decidio:
    "el dueño, 26/12/2026: las noches se pasan aunque falte el documento, con este aviso al abrir la cuenta y al salir, sin trabar (DEC-RES-118)",
  donde:
    "Pedernal-docs: tanda del 26/12; arquitectura/decisiones/registro/DEC-RES-118.json del repositorio de código",
} as const;
export const VER_CUENTA = {
  decidio: "el dueño aprobó «Ver cuenta» el 09/11 para el mostrador; se reusa tal cual",
  donde:
    "Pedernal-docs: textos-mostrador-pendientes.md §4; src/capacidades/vocabulario/catalogo-ventas.ts",
} as const;

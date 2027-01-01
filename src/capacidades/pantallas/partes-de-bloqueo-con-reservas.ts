import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Los textos de la ficha «Bloqueos» para bloquear una habitación con reservas y «Para resolver» (DEC-RES-160). */

const DELEGADO: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 30/12/2026: los textos de bloquear una habitación con reservas, acta A-112 punto 11 (DEC-RES-160)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-160.json del repositorio de código",
};

export const TEXTOS_DE_LA_FICHA_DE_BLOQUEO_CON_RESERVAS = {
  "reservas.bloqueos.afectadas": {
    usos: ["aviso de la ventana de alta con varias reservas"],
    fuente: DELEGADO,
  },
  "reservas.bloqueos.afectada": {
    usos: ["aviso de la ventana de alta con una reserva"],
    fuente: DELEGADO,
  },
  "reservas.bloqueos.bloquear_igual": {
    usos: ["botón de la ventana de alta con reservas"],
    fuente: DELEGADO,
  },
  "reservas.bloqueos.para_resolver": { usos: ["modelo de vista"], fuente: DELEGADO },
  "reservas.bloqueos.cambiar_habitacion": { usos: ["modelo de vista"], fuente: DELEGADO },
  "reservas.bloqueos.sin_libres": { usos: ["modelo de vista"], fuente: DELEGADO },
  "reservas.error.bloqueo_reservas_cambiaron": {
    usos: ["error del servidor (entró una reserva mientras la ventana estaba abierta)"],
    fuente: DELEGADO,
  },
  "reservas.error.entrada_habitacion_bloqueada": {
    usos: [
      "error del servidor (registrar la entrada o mudar a una habitación bloqueada a esa hora)",
    ],
    fuente: {
      decidio:
        "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: el aviso de la habitación bloqueada a esa hora (DEC-RES-175); la redacción es SUPUESTO (DEC-RES-176)",
      donde:
        "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-176.json del repositorio de código",
    },
  },
} as const;

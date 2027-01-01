import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Bloquear una habitación con reservas y «Para resolver» (acta A-112 punto 11): DEC-RES-160. */
const DE_BLOQUEO_CON_RESERVAS: FuenteDeTexto = { decision: "DEC-RES-160" };

export const TEXTOS_DE_BLOQUEO_CON_RESERVAS = {
  "reservas.bloqueos.afectadas": {
    porDefecto:
      "Hay {n} reservas en esas noches. Quedan en «Para resolver» hasta cambiarlas de habitación.",
    marcadores: ["n"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.afectada": {
    porDefecto:
      "Hay 1 reserva en esas noches. Queda en «Para resolver» hasta cambiarla de habitación.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.bloquear_igual": {
    porDefecto: "Bloquear igual",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.para_resolver": {
    porDefecto: "Para resolver",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.cambiar_habitacion": {
    porDefecto: "Cambiar habitación",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.sin_libres": {
    porDefecto: "No hay habitaciones libres de este tipo. Avisale a un administrador.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.error.bloqueo_reservas_cambiaron": {
    porDefecto: "Las reservas de esas noches cambiaron. Cerrá y revisalas antes de bloquear.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.error.entrada_habitacion_bloqueada": {
    porDefecto:
      "La habitación está bloqueada. Cambiá de habitación, o pedile a un gerente que levante el bloqueo.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-RES-176" },
  },
} as const;

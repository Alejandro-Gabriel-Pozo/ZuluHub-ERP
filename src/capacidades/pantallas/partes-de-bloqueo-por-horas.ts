import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que las fichas suman para bloquear por horas o sin fin (DEC-RES-179) y avisarlo al registrar la entrada (DEC-RES-180). */

const delegado = (que: string, decision: string): FuenteDeTexto => ({
  decidio: `por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: ${que} (${decision}); la redacción es SUPUESTO (DEC-RES-179 y DEC-RES-180)`,
  donde: `Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/${decision}.json del repositorio de código`,
});
const DE_ALTA = delegado("los textos de bloquear por horas o sin fecha de fin", "DEC-RES-179");
const DE_ENTRADA = delegado("el aviso de esos bloqueos al registrar la entrada", "DEC-RES-180");

export const TEXTOS_DE_LA_FICHA_DE_BLOQUEO_POR_HORAS = {
  "reservas.bloqueos.hora": {
    usos: ["rótulo de las dos horas de la ventana de alta"],
    fuente: DE_ALTA,
  },
  "reservas.calendario.sin_fin": {
    usos: ["casilla de la ventana de alta y renglón de la lista"],
    fuente: DE_ALTA,
  },
  "reservas.bloqueos.faltan_horas": {
    usos: ["ayuda de la ventana con una sola hora"],
    fuente: DE_ALTA,
  },
  "reservas.bloqueos.fin_antes": {
    usos: ["ayuda de la ventana con el fin antes del inicio"],
    fuente: DE_ALTA,
  },
  "reservas.bloqueos.afectada_en_horas": {
    usos: ["aviso de la ventana con una reserva en esas horas"],
    fuente: DE_ALTA,
  },
  "reservas.bloqueos.afectadas_en_horas": {
    usos: ["aviso de la ventana con varias reservas en esas horas"],
    fuente: DE_ALTA,
  },
  "reservas.reserva.bloqueo_terminado_sin_motivo": {
    usos: ["renglón de un bloqueo terminado en la lista"],
    fuente: DE_ENTRADA,
  },
  "reservas.error.bloqueo_terminado": {
    usos: ["error del servidor al levantar uno que ya terminó"],
    fuente: DE_ALTA,
  },
  "reservas.error.bloqueo_horario_terminado": {
    usos: ["error del servidor al cargar un horario que ya terminó"],
    fuente: DE_ALTA,
  },
} as const;

export const TEXTOS_DE_LA_FICHA_DE_RESERVA_CON_BLOQUEO_POR_HORAS = {
  "reservas.calendario.sin_fin": {
    usos: ["aviso de un bloqueo en curso sin fin"],
    fuente: DE_ENTRADA,
  },
  "reservas.reserva.bloqueo_termina": {
    usos: ["aviso de un bloqueo en curso"],
    fuente: DE_ENTRADA,
  },
  "reservas.reserva.bloqueo_terminado": {
    usos: ["aviso de un bloqueo terminado"],
    fuente: DE_ENTRADA,
  },
  "reservas.reserva.bloqueo_terminado_sin_motivo": {
    usos: ["el mismo aviso, sin motivo"],
    fuente: DE_ENTRADA,
  },
  "reservas.reserva.aviso_de_bloqueo_sin_fin": {
    usos: ["aviso de un bloqueo programado sin fin"],
    fuente: DE_ENTRADA,
  },
  "reservas.reserva.aviso_de_bloqueo_sin_fin_ni_motivo": {
    usos: ["el mismo aviso, sin motivo"],
    fuente: DE_ENTRADA,
  },
} as const;

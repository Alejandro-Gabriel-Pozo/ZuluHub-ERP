import { TEXTOS_DE_LA_FICHA_DE_RESERVA_CON_BLOQUEO_POR_HORAS } from "./partes-de-bloqueo-por-horas";
import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la ficha «Reserva» suma para confirmar y deshacer (DEC-RES-164). */

const DELEGADO: FuenteDeTexto = {
  decidio:
    "por delegación del dueño (fila 173 de decisiones-del-dueno-2026-11.md), 31/12/2026: las preguntas antes de registrar y los textos de «Deshacer», acta A-112 punto 5 (DEC-RES-164)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173) y arquitectura/decisiones/registro/DEC-RES-164.json del repositorio de código",
};

export const TEXTOS_DE_LA_FICHA_DE_DESHACER = {
  // Los avisos de bloqueo al registrar la entrada van juntos: los por noches están acá y los por horas o sin fin, en su archivo.
  ...TEXTOS_DE_LA_FICHA_DE_RESERVA_CON_BLOQUEO_POR_HORAS,
  "reservas.reserva.aviso_de_bloqueo": {
    usos: ["aviso al registrar la entrada en una habitación bloqueada"],
    fuente: DELEGADO,
  },
  "reservas.reserva.aviso_de_bloqueo_sin_motivo": {
    usos: ["el mismo aviso, con un bloqueo sin motivo"],
    fuente: DELEGADO,
  },
  "reservas.reserva.preguntar_entrada": {
    usos: ["pregunta antes de registrar la entrada"],
    fuente: DELEGADO,
  },
  "reservas.reserva.preguntar_salida": {
    usos: ["pregunta antes de registrar la salida"],
    fuente: DELEGADO,
  },
  "reservas.reserva.preguntar_no_show": {
    usos: ["pregunta antes de «no se presentó»"],
    fuente: DELEGADO,
  },
  "reservas.reserva.deshacer": { usos: ["botón, título y botón que confirma"], fuente: DELEGADO },
  "reservas.error.deshacer_con_permiso": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_ocupada": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_sena": { usos: ["rechazo del servidor al deshacer"], fuente: DELEGADO },
  "reservas.error.deshacer_cuenta_cerrada": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_factura": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_cobro": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_consumos": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_consumos_sin_permiso": {
    usos: ["el mismo rechazo, a quien no puede anularlos"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_pagos": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_con_pagos_sin_permiso": {
    usos: ["el mismo rechazo, a quien no puede anularlos"],
    fuente: DELEGADO,
  },
  "reservas.reserva.preguntar_deshacer_entrada": { usos: ["qué se deshace"], fuente: DELEGADO },
  "reservas.reserva.preguntar_deshacer_salida": { usos: ["qué se deshace"], fuente: DELEGADO },
  "reservas.reserva.preguntar_deshacer_no_show": { usos: ["qué se deshace"], fuente: DELEGADO },
  "reservas.reserva.preguntar_deshacer_cancelacion": { usos: ["qué se deshace"], fuente: DELEGADO },
  "reservas.error.deshacer_bloqueada": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
  "reservas.error.deshacer_sin_motivo": {
    usos: ["rechazo del servidor al deshacer"],
    fuente: DELEGADO,
  },
} as const;

export const BOTON_DE_DESHACER = {
  id: "deshacer",
  texto: "reservas.reserva.deshacer",
  hace: { envia: "estadias.deshacer" },
  sinPermiso: "AUSENTE",
} as const;

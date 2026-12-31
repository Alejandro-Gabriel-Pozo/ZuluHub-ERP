import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Confirmar la entrada, la salida y el «no vino», y deshacerlos (acta A-112 punto 5): DEC-RES-164. */
const DE_DESHACER: FuenteDeTexto = { decision: "DEC-RES-164" };

const t = <const T extends string>(porDefecto: T) => ({
  porDefecto,
  largoMaximo: 200,
  usos: ["DE_FICHA"] as const,
  fuente: DE_DESHACER,
});

/** Lo que se pregunta con el nombre del titular. */
const conTitular = <const T extends string>(porDefecto: T) => ({
  ...t(porDefecto),
  marcadores: ["titular"],
});

export const TEXTOS_DE_DESHACER = {
  "reservas.reserva.aviso_de_bloqueo": {
    ...t("La habitación está bloqueada del {desde} al {hasta}: {motivo}."),
    marcadores: ["desde", "hasta", "motivo"],
  },
  "reservas.reserva.aviso_de_bloqueo_sin_motivo": {
    ...t("La habitación está bloqueada del {desde} al {hasta}."),
    marcadores: ["desde", "hasta"],
  },
  "reservas.reserva.preguntar_entrada": conTitular("¿Registrar la entrada de {titular}?"),
  "reservas.reserva.preguntar_salida": conTitular("¿Registrar la salida de {titular}?"),
  "reservas.reserva.preguntar_no_show": conTitular("¿{titular} no se presentó?"),
  "reservas.reserva.preguntar_deshacer_entrada": conTitular("¿Deshacer la entrada de {titular}?"),
  "reservas.reserva.preguntar_deshacer_salida": conTitular("¿Deshacer la salida de {titular}?"),
  "reservas.reserva.preguntar_deshacer_no_show": conTitular(
    "¿Deshacer que {titular} no se presentó?",
  ),
  "reservas.reserva.preguntar_deshacer_cancelacion": conTitular(
    "¿Deshacer la cancelación de {titular}?",
  ),
  "reservas.reserva.deshacer": t("Deshacer"),
  "reservas.error.deshacer_con_permiso": t(
    "Solo podés deshacer lo que registraste hoy y sin movimientos después. Pedíselo a alguien con el permiso «Deshacer lo de otra persona o con movimientos».",
  ),
  "reservas.error.deshacer_sin_motivo": t("Falta el motivo. Escribilo y volvé a tocar «Deshacer»."),
  "reservas.error.deshacer_ocupada": t(
    "La habitación ya está ocupada esas noches. Avisale a un administrador.",
  ),
  "reservas.error.deshacer_bloqueada": t(
    "La habitación está bloqueada esas noches. Antes hay que levantar el bloqueo: avisale a un administrador.",
  ),
  "reservas.error.deshacer_sena": t("Primero anulá lo que se hizo con la seña."),
  "reservas.error.deshacer_cuenta_cerrada": t(
    "La cuenta ya está cerrada. Avisale a un administrador.",
  ),
  "reservas.error.deshacer_con_factura": t(
    "Hay una factura emitida. Antes hay que anularla con una nota de crédito: avisale a un administrador.",
  ),
  "reservas.error.deshacer_con_cobro": t(
    "Hay un cobro hecho al salir. Antes hay que anularlo en la cuenta: avisale a un administrador.",
  ),
  "reservas.error.deshacer_con_consumos": t(
    "La estadía tiene consumos cargados. Anulalos o registrá la salida.",
  ),
  "reservas.error.deshacer_con_consumos_sin_permiso": {
    ...t(
      "La estadía tiene consumos cargados. Pedíselo a alguien con el permiso «{permiso}», o registrá la salida.",
    ),
    marcadores: ["permiso"],
  },
  "reservas.error.deshacer_con_pagos": t(
    "La estadía tiene pagos cargados. Anulalos o registrá la salida.",
  ),
  "reservas.error.deshacer_con_pagos_sin_permiso": {
    ...t(
      "La estadía tiene pagos cargados. Pedíselo a alguien con el permiso «{permiso}», o registrá la salida.",
    ),
    marcadores: ["permiso"],
  },
} as const;

import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Confirmar la entrada, la salida y el «no vino», y deshacerlos (acta A-112 punto 5): DEC-RES-164. */
const DE_DESHACER: FuenteDeTexto = { decision: "DEC-RES-164" };

const t = <const T extends string>(porDefecto: T) => ({
  porDefecto,
  largoMaximo: 120,
  usos: ["DE_FICHA"] as const,
  fuente: DE_DESHACER,
});

export const TEXTOS_DE_DESHACER = {
  "reservas.reserva.preguntar_entrada": {
    ...t("¿Registrar la entrada de {titular}?"),
    marcadores: ["titular"],
  },
  "reservas.reserva.preguntar_salida": {
    ...t("¿Registrar la salida de {titular}?"),
    marcadores: ["titular"],
  },
  "reservas.reserva.preguntar_no_show": {
    ...t("¿{titular} no se presentó?"),
    marcadores: ["titular"],
  },
  "reservas.reserva.deshacer": t("Deshacer"),
  "reservas.error.deshacer_con_permiso": t(
    "Ya hubo movimientos en esta estadía. Pedile a gerencia o administración que lo deshaga.",
  ),
  "reservas.error.deshacer_ocupada": t(
    "La habitación ya está ocupada esas noches. Elegí otra o consultá con gerencia.",
  ),
  "reservas.error.deshacer_sena": t("Primero anulá lo que se hizo con la seña."),
  "reservas.error.deshacer_cuenta_cerrada": t(
    "La cuenta ya está cerrada. Consultá con administración.",
  ),
  "reservas.error.deshacer_con_factura": t(
    "Hay una factura emitida. Antes hay que anularla con una nota de crédito: pedíselo a administración.",
  ),
  "reservas.error.deshacer_con_cobro": t(
    "Hay un cobro hecho al salir. Antes hay que anularlo en la cuenta: pedíselo a gerencia o administración.",
  ),
} as const;

import type { FuenteDeTexto, TextoDeFicha } from "./textos-de-ficha-de-cobrar-a-cuenta";

/**
 * Los textos de «Cobrar a cuenta» (T1b-2a) en la ficha de las pantallas de la cuenta corriente: aparte de `ficha-de-cuenta-corriente.ts` por el tope de tamaño de archivo. Cada uno con su uso y su
 * fuente (`DEC-CCL-016`; «Se imputa» y «Queda a favor del cliente», `DEC-CCL-019`: el dueño los dejó como los propuso la sesión, 16/12/2026).
 */
const T1B2: FuenteDeTexto = {
  decidio:
    "el orquestador, 14/12/2026, por la delegación del dueño de la fila 173 (inventario de textos de la maqueta T1b-2: acepta título, reparto, pendiente, registrado y el origen del cobro a cuenta)",
  donde: "maqueta T1b-2 «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-016.json",
};
const DEL_DUENO: FuenteDeTexto = {
  decidio:
    "el dueño, 16/12/2026, canal: Padre: «Los textos los dejamos como los propuso la sesión»",
  donde: "inventario T1b-2 de «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-019.json",
};
const COBRANZA = "modelo-de-cobranza-a-cuenta.ts";

export const TEXTOS_DE_LA_FICHA_DE_COBRANZA_A_CUENTA = {
  "cuenta_corriente.cobro_a_cuenta.titulo": {
    usos: ["título de la pantalla «Cobrar a cuenta» y botón de la ficha del cliente que la abre"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.reparto": {
    usos: ["título de la tabla de la vista previa del reparto"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.pendiente": {
    usos: ["encabezado de columna del reparto: lo que le falta saldar a la deuda"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.registrado": {
    usos: ["insignia del recibo después de cobrar"],
    fuente: T1B2,
  },
  "cuenta_corriente.movimiento.origen_cobro_a_cuenta": {
    usos: [
      "modelo-de-cuenta-corriente.ts (origen de una cobranza o un saldo a favor de un cobro a cuenta)",
    ],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.se_imputa": {
    usos: [COBRANZA + " (encabezado de columna del reparto: cuánto se imputa a la deuda)"],
    fuente: DEL_DUENO,
  },
  "cuenta_corriente.cobro_a_cuenta.queda_a_favor": {
    usos: ["rótulo de lo que sobra de la cobranza y queda a favor del cliente"],
    fuente: DEL_DUENO,
  },
} as const satisfies Readonly<Record<string, TextoDeFicha>>;

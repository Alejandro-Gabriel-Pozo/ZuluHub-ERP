import type { FuenteDeTexto, TextoDeFicha } from "./textos-de-ficha-de-cobrar-a-cuenta";

/**
 * Los textos de «Cobrar a cuenta» (T1b-2a) en la ficha de las pantallas de la cuenta corriente: aparte de `ficha-de-cuenta-corriente.ts` por el tope de tamaño de archivo. Cada uno con su uso y su
 * fuente (`DEC-CCL-016`). Los de `PENDIENTES_DEL_DUENO` NO tienen fuente todavía (el orquestador los lleva al dueño): figuran para que la ficha no se desfase del catálogo, y mientras haya alguno la
 * ficha sigue «en construcción» (lo comprueba `test/web/ficha-de-cuenta-corriente.test.ts`).
 */
const T1B2: FuenteDeTexto = {
  decidio:
    "el orquestador, 14/12/2026, por la delegación del dueño de la fila 173 (inventario de textos de la maqueta T1b-2: acepta título, reparto, pendiente, registrado y el origen del cobro a cuenta)",
  donde: "maqueta T1b-2 «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-016.json",
};
const AL_DUENO: FuenteDeTexto = {
  decidio:
    "pendiente del dueño: el orquestador lo lleva (14/12/2026); sin fuente hasta su respuesta",
  donde: "inventario T1b-2, pendiente (DEC-CCL-016 no lo incluye)",
};
const COBRANZA = "modelo-de-cobranza-a-cuenta.ts";

/** Los textos de esta pantalla que esperan la respuesta del dueño. */
export const PENDIENTES_DEL_DUENO = [
  "cuenta_corriente.cobro_a_cuenta.se_imputa",
  "cuenta_corriente.cobro_a_cuenta.queda_a_favor",
] as const;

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
    fuente: AL_DUENO,
  },
  "cuenta_corriente.cobro_a_cuenta.queda_a_favor": {
    usos: ["rótulo de lo que sobra de la cobranza y queda a favor del cliente"],
    fuente: AL_DUENO,
  },
} as const satisfies Readonly<Record<string, TextoDeFicha>>;

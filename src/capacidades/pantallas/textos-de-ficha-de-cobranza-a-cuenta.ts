import type { FuenteDeTexto, TextoDeFicha } from "./textos-de-ficha-de-cobrar-a-cuenta";

/**
 * Los textos de «Cobrar a cuenta» (T1b-2a) en la ficha de las pantallas de la cuenta corriente: aparte de `ficha-de-cuenta-corriente.ts` por el tope de tamaño de archivo. Cada uno con su uso y su
 * fuente (`DEC-CCL-016`; «Se imputa» y «Queda a favor del cliente», `DEC-CCL-019`: el dueño los dejó como los propuso la sesión, 16/12/2026).
 */
const T1B2: FuenteDeTexto = {
  decidio:
    "el orquestador, 14/12/2026, por la delegación del dueño de la fila 173 (inventario de textos de la maqueta T1b-2: acepta título, reparto, pendiente, registrado, el origen del cobro a cuenta, aplicar y deshacer el saldo a favor y anular la cobranza)",
  donde: "maqueta T1b-2 «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-016.json",
};
const DEL_DUENO: FuenteDeTexto = {
  decidio:
    "el dueño, 16/12/2026, canal: Padre: «Los textos los dejamos como los propuso la sesión»",
  donde: "inventario T1b-2 de «Cobrar a cuenta»; arquitectura/decisiones/registro/DEC-CCL-019.json",
};
const SENA: FuenteDeTexto = {
  decidio:
    "SUPUESTO (DEC-CCL-071): propuesto por la sesión para «Deshacer una seña aplicada»; el dueño todavía no aprobó el texto (la regla de que no se vuelve a descontar sí la confirmó, 01/01/2027, canal: Padre)",
  donde: "plan de la pantalla (Diseño); arquitectura/decisiones/registro/DEC-CCL-071.json",
};
const COBRANZA = "modelo-de-cobranza-a-cuenta.ts";

/** Lo que cada cobro cubrió y lo que quedó a favor, en la ficha de la cuenta (pantalla 2 de cobros y facturas). */
const LO_CUBIERTO = {
  usos: ["ficha: lo que cubrió un cobro o un saldo a favor"],
  fuente: {
    decidio: "SUPUESTO con OK del orquestador, pendiente del dueño (DEC-CCL-061)",
    donde: "arquitectura/decisiones/registro/DEC-CCL-061.json",
  },
};

export const TEXTOS_DE_LA_FICHA_DE_COBRANZA_A_CUENTA = {
  "cuenta_corriente.sena_aplicada.nombre": {
    usos: ["nombre del renglón de una seña aplicada en «Aplicar saldo a favor»"],
    fuente: SENA,
  },
  "cuenta_corriente.sena_aplicada.sin_vuelta": {
    usos: ["aviso de la ventana de «Deshacer» una seña, antes de confirmar"],
    fuente: SENA,
  },
  "cuenta_corriente.sena_aplicada.con_nota": {
    usos: ["motivo del botón apagado y rechazo cuando la factura tiene nota de crédito"],
    fuente: SENA,
  },
  "cuenta_corriente.sena_aplicada.ya_cambio": {
    usos: ["aviso cuando otra persona ya cambió la seña"],
    fuente: SENA,
  },
  "cuenta_corriente.sena_aplicada.motivo_invalido": {
    usos: ["rechazo de un motivo sin palabras"],
    fuente: SENA,
  },
  "cuenta_corriente.movimiento.cubre": LO_CUBIERTO,
  "cuenta_corriente.movimiento.quedo_a_favor": LO_CUBIERTO,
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
  "cuenta_corriente.saldo_a_favor.aplicar_titulo": {
    usos: ["título de la pantalla «Aplicar saldo a favor» y enlace de la ficha que la abre"],
    fuente: T1B2,
  },
  "cuenta_corriente.saldo_a_favor.deuda": {
    usos: ["rótulo del selector de la deuda a la que se aplica el saldo a favor"],
    fuente: T1B2,
  },
  "cuenta_corriente.saldo_a_favor.importe": {
    usos: ["rótulo del importe a aplicar"],
    fuente: T1B2,
  },
  "cuenta_corriente.saldo_a_favor.aplicar": {
    usos: ["botón de aplicar el saldo a favor"],
    fuente: T1B2,
  },
  "cuenta_corriente.saldo_a_favor.deshacer": {
    usos: ["botón de cada aplicación vigente: la deshace"],
    fuente: T1B2,
  },
  "cuenta_corriente.movimiento.saldo_a_favor_aplicado": {
    usos: ["título de la lista de aplicaciones vigentes del saldo a favor"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.anular_titulo": {
    usos: ["título de la pantalla «Anular cobranza a cuenta»"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.motivo": {
    usos: ["rótulo del motivo de la anulación"],
    fuente: T1B2,
  },
  "cuenta_corriente.cobro_a_cuenta.anular": {
    usos: ["enlace de la fila de un cobro a cuenta en la ficha y botón de enviar la anulación"],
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

/**
 * Los botones de «Cobrar a cuenta» (T1b-2a) y de «Aplicar saldo a favor» y «Anular cobranza a cuenta» (T1b-2b) en la ficha de la cuenta corriente (aparte por el tope de tamaño de archivo).
 * Dónde va cada uno (DEC-CCL-018, el orquestador por la fila 174): «Deshacer» en la pantalla de aplicar saldo a favor, no en la lista de movimientos; la aplicación no entra al estado de cuenta;
 * «Anular cobranza» en toda fila de cobro a cuenta de la ficha, y sin el permiso el formulario sale apagado (el servidor decide).
 */
export const BOTONES_DE_LA_COBRANZA_A_CUENTA = [
  {
    id: "cobrar-a-cuenta",
    texto: "cuenta_corriente.cobro_a_cuenta.titulo",
    hace: { navega: "/caja/cuenta-corriente/[parteId]/cobrar-a-cuenta" },
    sinPermiso: "APAGADO",
  },
  {
    id: "cobrar-la-cobranza",
    texto: "cuenta_corriente.cobro.cobrar",
    hace: { envia: "cuenta_corriente.cobrar_a_cuenta" },
    sinPermiso: "APAGADO",
  },
  {
    id: "aplicar-saldo-a-favor",
    texto: "cuenta_corriente.saldo_a_favor.aplicar_titulo",
    hace: { navega: "/caja/cuenta-corriente/[parteId]/saldo-a-favor" },
    sinPermiso: "APAGADO",
  },
  {
    id: "aplicar",
    texto: "cuenta_corriente.saldo_a_favor.aplicar",
    hace: { envia: "cuenta_corriente.aplicar_saldo_a_favor" },
    sinPermiso: "APAGADO",
  },
  {
    id: "deshacer-aplicacion",
    texto: "cuenta_corriente.saldo_a_favor.deshacer",
    hace: { envia: "cuenta_corriente.deshacer_saldo_a_favor" },
    sinPermiso: "APAGADO",
  },
  {
    id: "anular-cobranza-a-cuenta",
    texto: "cuenta_corriente.cobro_a_cuenta.anular",
    hace: { envia: "cuenta_corriente.anular_cobranza_a_cuenta" },
    sinPermiso: "APAGADO",
  },
] as const;

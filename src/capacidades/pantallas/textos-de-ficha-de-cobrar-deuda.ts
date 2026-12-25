import type { TextoDeFicha, FuenteDeTexto } from "./textos-de-ficha-de-cobrar-a-cuenta";

/** Los textos de «Cobrar deuda» en la ficha de las pantallas de la cuenta corriente (aparte por el tope de tamaño de archivo). */
const COBRAR_DEUDA: FuenteDeTexto = {
  decidio: "el dueño, 25/12/2026 (mensajes relevados por el Padre; DEC-CCL-032)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-032.json",
};

export const TEXTOS_DE_LA_FICHA_DE_COBRAR_DEUDA = {
  "cuenta_corriente.cobrar_deuda.titulo": {
    usos: ["título de «Cobrar deuda», fila del menú y botón mientras no hay importe"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.buscar": {
    usos: ["rótulo del buscador de clientes con deuda"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.total": {
    usos: ["rótulo de lo que el cliente debe (hoja y recibo)"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.falta": {
    usos: ["lo que falta pagar de cada deuda"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.que_paga": {
    usos: ["rótulo de las deudas marcadas (hoja y recibo)"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.otra_sucursal": {
    usos: ["aviso: hay deuda en una sucursal que quien cobra no ve"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.saldo_a_favor": {
    usos: ["aviso: el cliente tiene saldo a favor"],
    fuente: COBRAR_DEUDA,
  },
  "cuenta_corriente.cobrar_deuda.tope": {
    usos: ["modelo-de-cobrar-deuda.ts: se quiere cobrar más de lo que debe"],
    fuente: COBRAR_DEUDA,
  },
} satisfies Record<string, TextoDeFicha>;

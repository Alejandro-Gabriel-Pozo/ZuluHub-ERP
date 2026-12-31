import type { ClaveDeTexto } from "../vocabulario/catalogo";
import type { FuenteDeTexto, TextoDeFicha } from "./textos-de-ficha-de-cobrar-a-cuenta";

/**
 * Los textos de «Compensar cuentas» (D) en la ficha de la pantalla: cada uno con su uso y su fuente. El orquestador los aceptó por la delegación del dueño de la fila 173 (inventario de textos de la pantalla),
 * y quedan asentados en `DEC-CCL-024` (la compensación en sí es `DEC-CCL-023`).
 */
const FUENTE: FuenteDeTexto = {
  decidio:
    "el orquestador, 21/12/2026, por la delegación del dueño de la fila 173 (inventario de textos de «Compensar cuentas»: título, los dos lados, importe, referencia, compensar, aviso de lados desiguales y compensaciones hechas)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-024.json",
};
const MODELO = "textos-de-compensar.ts";
const DEL_DUENO: FuenteDeTexto = {
  decidio: "el dueño, 26/12/2026 (actas A-78 y A-79)",
  donde: "arquitectura/decisiones/registro/DEC-FIS-150.json",
};
const DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio: "el orquestador, 31/12/2026, pendiente de OK del dueño",
  donde: "arquitectura/decisiones/registro/DEC-FIS-151.json",
};

export const TEXTOS_DE_LA_FICHA_DE_COMPENSAR = {
  "cuenta_corriente.compensar.titulo": {
    usos: [
      "título de la pantalla «Compensar cuentas» y enlace de la ficha del cliente que la abre",
    ],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.nos_debe": {
    usos: [MODELO + " (título del lado de las facturas que la parte nos debe)"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.le_debemos": {
    usos: [MODELO + " (título del lado de las facturas que le debemos a la parte)"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.importe": {
    usos: ["rótulo del importe de cada renglón y encabezado de las compensaciones hechas"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.referencia": {
    usos: ["rótulo de la referencia opcional de la compensación"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.compensar": {
    usos: ["botón que compensa los dos lados"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.lados_desiguales": {
    usos: ["aviso mientras los dos lados no suman lo mismo"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.hechas": {
    usos: ["título de la lista de compensaciones hechas, con su «Anular»"],
    fuente: FUENTE,
  },
  "cuenta_corriente.compensar.facturar": {
    usos: ["acceso a facturar la venta elegida que no tiene factura autorizada"],
    fuente: DEL_ORQUESTADOR,
  },
  "cuenta_corriente.compensar.ver_comprobante": {
    usos: ["acceso al comprobante que ARCA todavía no contestó"],
    fuente: DEL_ORQUESTADOR,
  },
  "cuenta_corriente.compensar.pedile_que_la_facture": {
    usos: ["aviso a quien compensa y no puede facturar esa venta"],
    fuente: DEL_DUENO,
  },
} as const satisfies Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;

import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la ficha «Reserva» suma para decir por qué sigue abierta la cuenta de una habitación finalizada, cancelada o que no se presentó, o que está saldada (DEC-RES-180). */

const DEL_FOLIO: FuenteDeTexto = {
  decidio:
    "el dueño quiere saber que la cuenta sigue abierta y por qué (DEC-RES-180); el texto es SUPUESTO",
  donde:
    "Pedernal-docs; arquitectura/decisiones/registro/DEC-RES-180.json del repositorio de código",
};
const SALDADA: FuenteDeTexto = {
  decidio:
    "el dueño quiere saber si la cuenta está cerrada (DEC-RES-180); «Saldada» es SUPUESTO (DEC-CCL-059), ya usado en el comprobante",
  donde:
    "Pedernal-docs; arquitectura/decisiones/registro/DEC-CCL-059.json del repositorio de código",
};
const FALTA_COBRAR: FuenteDeTexto = {
  decidio: "el dueño: texto ya usado en el cobro, que se reusa tal cual",
  donde: "Pedernal-docs; src/capacidades/vocabulario",
};

const de = (fuente: FuenteDeTexto) => ({
  usos: ["cuenta de una habitación finalizada, cancelada o no presentada (modelo-del-folio.ts)"],
  fuente,
});

export const TEXTOS_DE_LA_FICHA_DEL_FOLIO = {
  "cuenta_corriente.factura.saldada": de(SALDADA),
  "ventas.cobro.falta_cobrar": de(FALTA_COBRAR),
  "reservas.folio.a_favor": de(DEL_FOLIO),
  "reservas.folio.factura_pendiente": de(DEL_FOLIO),
  "reservas.folio.pendiente_a_cuenta": de(DEL_FOLIO),
  "reservas.folio.resto_a_cuenta": de(DEL_FOLIO),
  "reservas.folio.ver_factura": de(DEL_FOLIO),
};

export const ARCHIVOS_DEL_FOLIO = [
  "apps/web/ui/plantillas/reservas/modelo-del-folio.ts",
  "apps/web/ui/plantillas/reservas/LineasDelFolio.tsx",
] as const;

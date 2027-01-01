import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la ficha «Reserva» suma para avisar entrada anticipada y salida tarde (DEC-RES-200). */
const AVISA_SIN_TRABAR: FuenteDeTexto = {
  decidio: "el orquestador, 01/01/2027; el texto es SUPUESTO (DEC-RES-200)",
  donde: "arquitectura/decisiones/registro/DEC-RES-200.json",
};

const del = (...usos: string[]) => ({ usos, fuente: AVISA_SIN_TRABAR });

export const TEXTOS_DE_LA_FICHA_DEL_HORARIO = {
  "reservas.horario.entrada_anticipada": del(
    "aviso en la ventana de la entrada y en la tarjeta de quien entró antes de hora",
  ),
  "reservas.horario.salida_tarde": del("aviso en la ventana de la salida pasada la hora"),
  "reservas.error.entrada_antes_de_fecha": del("rechazo de la entrada antes de su fecha"),
};

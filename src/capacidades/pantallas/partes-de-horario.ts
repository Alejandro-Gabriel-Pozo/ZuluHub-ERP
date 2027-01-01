import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la ficha «Reserva» suma para avisar entrada anticipada y salida tarde (DEC-RES-200). */
const AVISA_SIN_TRABAR: FuenteDeTexto = {
  decidio:
    "el dueño quiere que se avise la entrada anticipada y la salida tarde sin trabar (DEC-RES-200); el texto es SUPUESTO",
  donde:
    "Pedernal-docs; arquitectura/decisiones/registro/DEC-RES-200.json del repositorio de código",
};

const del = (...usos: string[]) => ({ usos, fuente: AVISA_SIN_TRABAR });

export const TEXTOS_DE_LA_FICHA_DEL_HORARIO = {
  "reservas.horario.entrada_anticipada": del("aviso en la ventana de la entrada antes de la hora"),
  "reservas.horario.salida_tarde": del("aviso en la ventana de la salida pasada la hora"),
  "reservas.horario.salida_tarde_de_otro_dia": del("el mismo aviso cuando la salida era otro día"),
  "ventas.habitacion.cargar": del(
    "enlace para cargar el recargo desde la ventana de la salida tarde y la tarjeta de quien entró antes",
  ),
  "ventas.habitacion.sin_consumos": del("por qué ese enlace está apagado"),
  "reservas.error.entrada_antes_de_fecha": del("rechazo de la entrada antes de su fecha"),
};

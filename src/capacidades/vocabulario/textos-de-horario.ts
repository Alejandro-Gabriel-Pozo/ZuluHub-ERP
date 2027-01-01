import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Los avisos de entrada anticipada y salida tarde y el rechazo de quien llega antes de su fecha. SUPUESTO (DEC-RES-200): van a la hoja del dueño. */
const DEL_HORARIO: FuenteDeTexto = { decision: "DEC-RES-200" };
const conHora = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DEL_HORARIO, marcadores: ["hora"] }) as const;

export const TEXTOS_DE_HORARIO = {
  "reservas.horario.entrada_anticipada": conHora(
    "Entrada anticipada: la habitación se entrega a las {hora}.",
  ),
  "reservas.horario.salida_tarde": conHora("Salida tarde: la salida era a las {hora}."),
  "reservas.horario.salida_tarde_de_otro_dia": {
    ...conHora("Salida tarde: la salida era el {fecha} a las {hora}."),
    marcadores: ["fecha", "hora"],
  },
  "reservas.error.entrada_antes_de_fecha": {
    porDefecto: "Todavía no es el día de entrada: primero cambiá la fecha con «Reprogramar».",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DEL_HORARIO,
  },
} as const;

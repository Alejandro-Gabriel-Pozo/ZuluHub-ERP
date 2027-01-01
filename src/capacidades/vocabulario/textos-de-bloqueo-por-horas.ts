import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/** Bloquear por horas o sin fecha de fin (DEC-RES-175): la ventana y la lista. «Sin fecha de fin» es `reservas.calendario.sin_fin`. */
const DE_ALTA_POR_HORAS: FuenteDeTexto = { decision: "DEC-RES-179" };
/** Lo que se avisa al registrar la entrada de un bloqueo por horas o sin fin. */
const DE_AVISO_AL_ENTRAR: FuenteDeTexto = { decision: "DEC-RES-180" };

export const TEXTOS_DE_BLOQUEO_POR_HORAS = {
  "reservas.bloqueos.hora": { porDefecto: "Hora", usos: ["DE_FICHA"], fuente: DE_ALTA_POR_HORAS },
  "reservas.bloqueos.faltan_horas": {
    porDefecto: "Cargá las dos horas, o ninguna.",
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.bloqueos.fin_antes": {
    porDefecto: "El fin tiene que ser posterior al inicio.",
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.bloqueos.afectada_en_horas": {
    porDefecto: "Hay 1 reserva en esas horas.",
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.bloqueos.afectadas_en_horas": {
    porDefecto: "Hay {n} reservas en esas horas.",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.error.bloqueo_horario_terminado": {
    porDefecto: "Ese horario ya terminó.",
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.error.bloqueo_terminado": {
    porDefecto: "El bloqueo ya terminó: no hace falta levantarlo.",
    usos: ["DE_FICHA"],
    fuente: DE_ALTA_POR_HORAS,
  },
  "reservas.reserva.bloqueo_termina": {
    porDefecto: "Termina el {fecha} a las {hora}.",
    marcadores: ["fecha", "hora"],
    usos: ["DE_FICHA"],
    fuente: DE_AVISO_AL_ENTRAR,
  },
  "reservas.reserva.bloqueo_terminado": {
    porDefecto: "El bloqueo terminó el {fecha} a las {hora}: {motivo}.",
    marcadores: ["fecha", "hora", "motivo"],
    largoMaximo: 200,
    usos: ["DE_FICHA"],
    fuente: DE_AVISO_AL_ENTRAR,
  },
  "reservas.reserva.bloqueo_terminado_sin_motivo": {
    porDefecto: "El bloqueo terminó el {fecha} a las {hora}.",
    marcadores: ["fecha", "hora"],
    usos: ["DE_FICHA"],
    fuente: DE_AVISO_AL_ENTRAR,
  },
  "reservas.reserva.aviso_de_bloqueo_sin_fin": {
    porDefecto: "La habitación está bloqueada desde el {desde}, sin fecha de fin: {motivo}.",
    marcadores: ["desde", "motivo"],
    largoMaximo: 200,
    usos: ["DE_FICHA"],
    fuente: DE_AVISO_AL_ENTRAR,
  },
  "reservas.reserva.aviso_de_bloqueo_sin_fin_ni_motivo": {
    porDefecto: "La habitación está bloqueada desde el {desde}, sin fecha de fin.",
    marcadores: ["desde"],
    usos: ["DE_FICHA"],
    fuente: DE_AVISO_AL_ENTRAR,
  },
} as const;

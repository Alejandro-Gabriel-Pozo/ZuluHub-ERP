import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Calendario» de Reservas (prefijo `reservas.calendario.`): todos salen de la maqueta v8 que el dueño aprobó el 12/12/2026 (artifact YC8t9Nnvc1spQSR1Yfs3e4), con el
 * inventario y los recortes R1 a R5 que aceptó la orquestadora (DEC-RES-041, por confirmar). Lo que la maqueta repite de otras pantallas se reusa de su clave («Habitaciones», «Libres», «Hoy»,
 * «Cerrar», «{n} habitaciones», «Bloqueos»): acá solo está lo propio del calendario (y lo de los bloqueos con hora, DEC-RES-177). Quién los consume lo declara la ficha (`ficha-de-calendario.ts`): `usos: ["DE_FICHA"]`.
 * «{n} noches» y «1 noche» van sin el armado: el modelo los une con « · » al nombre del armado cuando la estadía lo tiene.
 */
const DE_LA_MAQUETA_V8: FuenteDeTexto = { decision: "DEC-RES-041" };
const de = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA_V8 }) as const;

// SUPUESTO del orquestador, pendiente del dueño: la marca de los bloqueos con hora o sin fin (DEC-RES-175).
const deLosBloqueosConHora = (porDefecto: string) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente: { decision: "DEC-RES-177" } }) as const;

export const TEXTOS_DEL_CALENDARIO = {
  "reservas.calendario.titulo": de("Calendario"),
  "reservas.calendario.habitacion": de("Habitación"),
  "reservas.calendario.buscar": de("Buscar huésped o habitación"),
  "reservas.calendario.semana_anterior": de("Semana anterior"),
  "reservas.calendario.semana_siguiente": de("Semana siguiente"),
  "reservas.calendario.mes_anterior": de("Mes anterior"),
  "reservas.calendario.mes_siguiente": de("Mes siguiente"),
  "reservas.calendario.semana": de("Semana"),
  "reservas.calendario.mes": de("Mes"),
  "reservas.calendario.bloquear": de("Bloquear una habitación"),
  "reservas.calendario.nueva_reserva": de("Nueva reserva"),
  "reservas.calendario.ocupacion_de_hoy": de("Ocupación de hoy"),
  "reservas.calendario.llegadas_hoy": de("Llegadas hoy"),
  "reservas.calendario.salidas_hoy": de("Salidas hoy"),
  "reservas.calendario.en_la_casa": de("En la casa"),
  "reservas.calendario.noche": de("1 noche"),
  "reservas.calendario.noches": { ...de("{n} noches"), marcadores: ["n"] },
  "reservas.calendario.estado_a_llegar": de("Confirmada"),
  "reservas.calendario.finalizada": de("Finalizada"),
  "reservas.calendario.bloqueo": de("Bloqueo"),
  "reservas.calendario.grupo": de("Grupo"),
  "reservas.calendario.hasta_hora": {
    ...deLosBloqueosConHora("hasta {hora}"),
    marcadores: ["hora"],
  },
  "reservas.calendario.sin_fin": deLosBloqueosConHora("Sin fecha de fin"),
  "reservas.calendario.referencias": de("Referencias"),
  "reservas.calendario.resumen_del_dia": de("Resumen del día"),
  "reservas.calendario.todo_el_hotel": de("Todo el hotel"),
  "reservas.calendario.no_habilitadas": de("No habilitadas"),
  "reservas.calendario.reservadas": de("Reservadas"),
  "reservas.calendario.vacio": de("No hay habitaciones cargadas."),
} as const;

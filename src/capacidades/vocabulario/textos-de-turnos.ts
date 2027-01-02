/** Los textos de las pantallas de Turnos (DEC-RES-234, SUPUESTO del orquestador). */
const FUENTE = { decision: "DEC-RES-234" } as const;

export const TEXTOS_DE_TURNOS = {
  "turnos.menu.area": {
    porDefecto: "Turnos",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.titulo": {
    porDefecto: "Profesionales",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.agregar": {
    porDefecto: "Agregar profesional",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.editar": {
    porDefecto: "Editar",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.ventana": {
    porDefecto: "Profesional",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.nombre": {
    porDefecto: "Nombre",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.usuario": {
    porDefecto: "Usuario",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.sin_usuario": {
    porDefecto: "Sin usuario",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.usuario_ocupado": {
    porDefecto: "{usuario} · ya es profesional",
    marcadores: ["usuario"],
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.usuario_numero": {
    porDefecto: "Usuario {numero}",
    marcadores: ["numero"],
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.baja_desde": {
    porDefecto: "Dar de baja desde",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.baja_ayuda": {
    porDefecto: "Desde hoy y después del día del alta. Vacío: atiende.",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.de_baja": {
    porDefecto: "De baja desde el {fecha}",
    marcadores: ["fecha"],
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.quedan": {
    porDefecto: "Turnos dados desde ese día: {cantidad}. No se cancelan: avisales a los clientes.",
    marcadores: ["cantidad"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.profesionales.vacio": {
    porDefecto: "Todavía no hay profesionales cargados.",
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.error.profesional_ya_existe": {
    porDefecto: "Ya hay un profesional con ese nombre (puede estar de baja).",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.error.usuario_ya_es": {
    porDefecto: "Ese usuario ya es otro profesional (puede estar de baja).",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.error.baja_invalida": {
    porDefecto: "La baja va desde hoy y después del día del alta.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
  "turnos.error.profesional_cambio": {
    porDefecto: "Alguien cambió este profesional. Volvé a abrirlo.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: FUENTE,
  },
} as const;

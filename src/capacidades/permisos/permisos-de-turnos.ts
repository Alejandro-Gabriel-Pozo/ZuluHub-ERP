import { PERMISOS_DE_RESERVAS } from "./permisos-de-reservas";

/**
 * Quién tiene cada permiso de Turnos (dar y cancelar: dueño, DEC-RES-210; «ver todas»: supuesto del orquestador). Dar y cancelar turnos es de los tres roles, cada uno en SU agenda; tocar la de otro profesional exige
 * además `agenda.ver_todas` (gerente y administrador; delegable). El módulo nace `en_desarrollo`: mientras no se abra, estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_TURNOS = {
  // Si el operador la trae de fábrica es una pregunta abierta al dueño: hasta entonces, no.
  "agenda.ver_todas": ["GERENTE", "ADMINISTRADOR"],
  // Servicios y quién los atiende (SUPUESTO de la sesión, DEC-RES-215).
  "turnos.configurar": ["GERENTE", "ADMINISTRADOR"],
  "turnos.crear": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "turnos.cancelar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
} as const;

/** Las filas de los dos módulos juntas: así la matriz central no crece (su tope solo baja). */
export const PERMISOS_DE_RESERVAS_Y_TURNOS = {
  ...PERMISOS_DE_RESERVAS,
  ...PERMISOS_DE_TURNOS,
} as const;

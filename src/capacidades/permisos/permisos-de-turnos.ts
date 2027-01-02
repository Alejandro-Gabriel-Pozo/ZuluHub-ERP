import { PERMISOS_DE_RESERVAS } from "./permisos-de-reservas";

/**
 * Quién tiene cada permiso de Turnos (dar y cancelar: dueño, DEC-RES-210; «ver todas»: supuesto del orquestador). Dar y cancelar turnos es de los tres roles, cada uno en SU agenda; tocar la de otro profesional exige
 * además `agenda.ver_todas` (los tres roles; se puede quitar con un rol propio). El módulo nace `en_desarrollo`: mientras no se abra, estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_TURNOS = {
  // El operador también: quien atiende no tiene agenda propia (SUPUESTO del orquestador, DEC-RES-217).
  "agenda.ver_todas": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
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

import { PERMISOS_DE_CONSULTAS_DE_ALOJAMIENTO } from "./permisos-de-consultas_de_alojamiento";
import { PERMISOS_DE_RESERVAS } from "./permisos-de-reservas";

/**
 * Quién tiene cada permiso de Turnos (dar y cancelar: dueño, DEC-RES-210; «ver todas»: supuesto del orquestador). Dar y cancelar turnos es de los tres roles, cada uno en SU agenda; tocar la de otro profesional exige
 * además `agenda.ver_todas` (gerente y administrador; delegable). El módulo nace `en_desarrollo`: mientras no se abra, estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_TURNOS = {
  "agenda.ver_todas": ["GERENTE", "ADMINISTRADOR"],
  // Servicios y quién los atiende (SUPUESTO de la sesión, DEC-RES-215).
  "turnos.configurar": ["GERENTE", "ADMINISTRADOR"],
  "turnos.crear": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "turnos.cancelar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
} as const;

/** Las filas de los módulos de `modulos/reservas` juntas: así la matriz central no crece (su tope solo baja). */
export const PERMISOS_DE_RESERVAS_Y_TURNOS = {
  ...PERMISOS_DE_RESERVAS,
  ...PERMISOS_DE_TURNOS,
  ...PERMISOS_DE_CONSULTAS_DE_ALOJAMIENTO,
} as const;

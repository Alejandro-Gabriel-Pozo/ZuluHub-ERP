/**
 * Quién tiene cada permiso de las consultas de alojamiento (SUPUESTO, DEC-RES-223): los tres roles las ven y las atienden; retener y reservar piden además `estadias.crear`. El módulo está `en_desarrollo`:
 * mientras no se abra, estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_CONSULTAS_DE_ALOJAMIENTO = {
  "consultas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "consultas.atender": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
} as const;

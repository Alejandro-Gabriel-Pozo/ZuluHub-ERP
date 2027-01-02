import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** Los nombres de los permisos de Agencias en la pantalla de roles. SUPUESTO (DEC-RES-242). */
const FUENTE = { decision: "DEC-RES-242" } as const;

export const TEXTOS_DE_ACCIONES_DE_AGENCIAS = {
  "roles.accion.agencias.ver": nombreDeAccionDeRol("Ver agencias y comisiones", undefined, FUENTE),
  "roles.accion.agencias.gestionar": nombreDeAccionDeRol(
    "Cargar agencias y su comisión",
    undefined,
    FUENTE,
  ),
  "roles.accion.agencias.asignar": nombreDeAccionDeRol(
    "Poner la agencia en una reserva",
    undefined,
    FUENTE,
  ),
  "roles.accion.agencias.liquidar": nombreDeAccionDeRol(
    "Liquidar comisiones de agencias",
    undefined,
    FUENTE,
  ),
  "roles.accion.agencias.anular_liquidacion": nombreDeAccionDeRol(
    "Anular liquidaciones de agencias",
    undefined,
    FUENTE,
  ),
} as const;

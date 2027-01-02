import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const nombre = (porDefecto: string) =>
  nombreDeAccionDeRol(porDefecto, undefined, { decision: "DEC-RES-212" });

/** Los nombres de los permisos de Turnos en la pantalla de roles (DEC-RES-212, pendientes de OK). */
export const TEXTOS_DE_ACCIONES_DE_TURNOS = {
  "roles.accion.agenda.ver_todas": nombre("Ver todas las agendas"),
  "roles.accion.turnos.configurar": nombreDeAccionDeRol(
    "Configurar los servicios de turnos",
    undefined,
    {
      decision: "DEC-RES-215",
    },
  ),
  "roles.accion.turnos.crear": nombre("Dar turnos"),
  "roles.accion.turnos.cancelar": nombre("Cancelar turnos"),
} as const;

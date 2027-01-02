import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const nombre = (porDefecto: string) =>
  nombreDeAccionDeRol(porDefecto, undefined, { decision: "DEC-RES-232" });

/** Los nombres de los permisos de la reserva de mesa en la pantalla de roles (DEC-RES-232, pendientes de OK). Van en el grupo del Salón. */
export const TEXTOS_DE_ACCIONES_DE_MESAS = {
  "roles.accion.salon.reservar_mesa": nombre("Reservar mesas"),
  "roles.accion.salon.cancelar_reserva_de_mesa": nombre("Cancelar reservas de mesa"),
  "roles.accion.salon.configurar_reservas_de_mesa": nombre("Configurar las reservas de mesa"),
} as const;

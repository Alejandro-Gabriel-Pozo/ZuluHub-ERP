import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-RES-038" } as const;
const nombre = (porDefecto: string) => nombreDeAccionDeRol(porDefecto, undefined, FUENTE);

/** Los nombres de los diez permisos de armados y camas (Reservas, 0175): DEC-RES-038, por aceptar por el orquestador (delegación fila 173); las reglas de quién los tiene, el patrón de los tipos de habitación (DEC-RES-014). */
export const TEXTOS_DE_ACCIONES_DE_ARMADOS = {
  "roles.accion.armados.ver": nombre("Ver los armados"),
  "roles.accion.armados.crear": nombre("Crear armados"),
  "roles.accion.armados.editar": nombre("Editar armados"),
  "roles.accion.armados.desactivar": nombre("Desactivar armados"),
  "roles.accion.armados.reactivar": nombre("Reactivar armados"),
  "roles.accion.camas.ver": nombre("Ver las camas"),
  "roles.accion.camas.crear": nombre("Crear camas"),
  "roles.accion.camas.editar": nombre("Editar camas"),
  "roles.accion.camas.desactivar": nombre("Desactivar camas"),
  "roles.accion.camas.reactivar": nombre("Reactivar camas"),
} as const;

import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-RES-037" } as const;
const nombre = (porDefecto: string) => nombreDeAccionDeRol(porDefecto, undefined, FUENTE);

/** Los nombres de los ocho permisos de estadías (Reservas, R2 y R3): DEC-RES-037, por aceptar por el orquestador (delegación fila 173); las reglas de quién los tiene, supuestos del orquestador del 12/12/2026. */
export const TEXTOS_DE_ACCIONES_DE_ESTADIAS = {
  "roles.accion.estadias.ver": nombre("Ver las estadías"),
  "roles.accion.estadias.crear": nombre("Crear estadías"),
  "roles.accion.estadias.editar": nombre("Editar estadías"),
  "roles.accion.estadias.reprogramar": nombre("Reprogramar estadías"),
  "roles.accion.estadias.registrar_entrada": nombre("Registrar entradas"),
  "roles.accion.estadias.cancelar": nombre("Cancelar estadías"),
  "roles.accion.estadias.registrar_salida": nombre("Registrar salidas"),
  "roles.accion.estadias.marcar_no_show": nombre("Marcar que no se presentaron"),
} as const;

import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso de editar el nombre para mostrar de un usuario (dueño, 25/12/2026): DEC-IDE-017. */
export const TEXTOS_DE_ACCIONES_DE_NOMBRE_PARA_MOSTRAR = {
  "roles.accion.usuarios.editar_nombre": nombreDeAccionDeRol(
    "Editar el nombre para mostrar",
    undefined,
    { decision: "DEC-IDE-017" },
  ),
} as const;

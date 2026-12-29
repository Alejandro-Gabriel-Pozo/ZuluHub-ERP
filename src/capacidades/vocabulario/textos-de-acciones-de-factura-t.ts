import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El nombre del permiso de quitar la factura T de una estadía: las palabras del dueño (A-79; DEC-FIS-130). */
export const TEXTOS_DE_ACCIONES_DE_FACTURA_T = {
  "roles.accion.comprobantes.quitar_factura_t": nombreDeAccionDeRol(
    "Quitar la T vinculada",
    undefined,
    { decision: "DEC-FIS-130" },
  ),
} as const;

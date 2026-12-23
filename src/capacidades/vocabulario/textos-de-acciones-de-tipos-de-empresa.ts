import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-RES-082" } as const;

/** El nombre del permiso de la lista de tipos de habitación de la empresa (Reservas, plan B' de Tarifas, B1): DEC-RES-082 (rótulo aceptado por el orquestador, delegación fila 173); quién lo tiene, DEC-RES-081. */
export const TEXTOS_DE_ACCIONES_DE_TIPOS_DE_EMPRESA = {
  "roles.accion.tipos_de_empresa.editar": nombreDeAccionDeRol(
    "Editar los tipos de la empresa",
    undefined,
    FUENTE,
  ),
} as const;

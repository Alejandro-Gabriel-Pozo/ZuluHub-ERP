import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const nombre = (porDefecto: string) =>
  nombreDeAccionDeRol(porDefecto, undefined, { decision: "DEC-RES-228" });

/** Los nombres de los dos permisos de las consultas de alojamiento en la pantalla de roles (DEC-RES-228). */
export const TEXTOS_DE_ACCIONES_DE_CONSULTAS = {
  "roles.accion.consultas.ver": nombre("Ver las consultas"),
  "roles.accion.consultas.atender": nombre("Atender consultas"),
} as const;

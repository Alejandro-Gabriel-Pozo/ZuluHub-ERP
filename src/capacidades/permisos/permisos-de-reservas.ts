import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

/**
 * Quién tiene cada permiso de la configuración de Reservas (PR-RES-1). SUPUESTO conservador (DEC-RES-014): son PERMISOS y los resuelve el dueño; hasta entonces, ante la duda, más cerrado.
 * Recepción (el operador) mira los tipos y las habitaciones; darlos de alta, editarlos (incluido el encuadre fiscal del tipo, que el brief fiscal §3.10 deja en administración o gerencia),
 * desactivarlos y reactivarlos es del gerente y del administrador. El módulo nace `en_desarrollo`: mientras no se abra, el guard rechaza todo y estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_RESERVAS = {
  "tipos_de_habitacion.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "tipos_de_habitacion.crear": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.editar": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "habitaciones.crear": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.editar": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.dar_de_baja": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.reactivar": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["reservas"]["acciones"],
  readonly RolDeEmpresa[]
>;

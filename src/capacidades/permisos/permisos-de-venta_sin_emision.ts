import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

/**
 * Quién tiene cada permiso de «Comprobantes de venta cargados» (CVC-2a). SUPUESTO conservador (DEC-CVC-018; brief `PR-CVC-…-DISENO.md` §6, tabla de los diez permisos; Q4, Q16, Q17, Q25 y Q30):
 * son PERMISOS y los resuelve el dueño; hasta entonces, ante la duda, más cerrado. El operador mira, carga, completa y vincula cobros (en su sucursal: el alcance lo valida el servidor);
 * corregir, anular, importar, exportar y administrar (conceptos y puntos de venta) son del gerente y del administrador. El módulo nace `en_desarrollo`: mientras no se abra, el guard
 * rechaza todo y estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_VENTA_SIN_EMISION = {
  "ventas_cargadas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "ventas_cargadas.cargar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "ventas_cargadas.completar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "ventas_cargadas.vincular_cobros": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "ventas_cargadas.corregir": ["GERENTE", "ADMINISTRADOR"],
  "ventas_cargadas.anular": ["GERENTE", "ADMINISTRADOR"],
  "ventas_cargadas.importar": ["GERENTE", "ADMINISTRADOR"],
  "ventas_cargadas.exportar": ["GERENTE", "ADMINISTRADOR"],
  "ventas_cargadas.administrar_conceptos": ["GERENTE", "ADMINISTRADOR"],
  "ventas_cargadas.administrar_puntos_de_venta": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["venta_sin_emision"]["acciones"],
  readonly RolDeEmpresa[]
>;

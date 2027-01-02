import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

/** Quién tiene cada permiso de Abonos: de fábrica solo el gerente, delegable por rol (un abono compromete plata todos los meses). SUPUESTO (DEC-RES-194). */
export const PERMISOS_DE_ABONOS = {
  "abonos.gestionar": ["GERENTE"],
  // Quien atiende la caja cobra cuotas; además necesita los permisos de vender. SUPUESTO (DEC-RES-196).
  "abonos.cobrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["abonos"]["acciones"],
  readonly RolDeEmpresa[]
>;

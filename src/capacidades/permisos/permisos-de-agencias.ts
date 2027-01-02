import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import { PERMISOS_DE_ABONOS } from "./permisos-de-abonos";
import type { RolDeEmpresa } from "./roles";

/** Quién tiene cada permiso de Agencias, delegable por rol. El porcentaje y la liquidación son dinero: de fábrica, solo el gerente. SUPUESTO (DEC-RES-242). */
export const PERMISOS_DE_AGENCIAS = {
  "agencias.ver": ["GERENTE", "ADMINISTRADOR"],
  "agencias.gestionar": ["GERENTE"],
  "agencias.asignar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "agencias.liquidar": ["GERENTE"],
  "agencias.anular_liquidacion": ["GERENTE"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["agencias"]["acciones"],
  readonly RolDeEmpresa[]
>;

/** Abonos y Agencias, juntos: así la matriz central no crece (su tope solo baja). */
export const PERMISOS_DE_ABONOS_Y_AGENCIAS = {
  ...PERMISOS_DE_ABONOS,
  ...PERMISOS_DE_AGENCIAS,
} as const;

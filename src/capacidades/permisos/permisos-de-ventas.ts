import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_VENTAS = {
  // Ventas (e4 §3.14, tabla exacta de S4). Anular línea, anular cuenta y corregir ticket: decisión 155, el operador
  // puede, todo auditado.
  "ventas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Dueño, 25/12/2026 (DEC-IDE-015): aparte de `ventas.ver`; el operador no.
  "informe_de_anulaciones.ver": ["GERENTE", "ADMINISTRADOR"],
  // Dueño, 17/12 y 29/12/2026 (DEC-VEN-182): permiso propio. SUPUESTO: de fábrica gerente y administrador, delegable.
  "cortesias.dar": ["GERENTE", "ADMINISTRADOR"],
  "cuentas.abrir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.agregar_linea": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.cerrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.anular_linea": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.anular": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "tickets.cobrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "tickets.corregir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // El servicio de la sucursal (dueño 30/11/2026, DEC-VEN-009): el operador abre y cierra, como el gerente y el administrador; los tres lo ven. Sin piso, delegable.
  "servicio.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "servicio.abrir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "servicio.cerrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["ventas"]["acciones"],
  readonly RolDeEmpresa[]
>;

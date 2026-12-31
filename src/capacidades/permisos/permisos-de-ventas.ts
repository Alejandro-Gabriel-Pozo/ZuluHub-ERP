import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_VENTAS = {
  // Ventas (e4 §3.14, tabla exacta de S4). Anular línea, anular cuenta y corregir ticket: decisión 155, el operador
  // puede, todo auditado.
  "ventas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // «Facturar antes de cobrar»: la enciende o apaga el gerente (DEC-FIS-097), delegable (DEC-FIS-156).
  "ventas.configurar": ["GERENTE"],
  // Dueño, 25/12/2026 (DEC-IDE-015): aparte de `ventas.ver`; el operador no.
  "informe_de_anulaciones.ver": ["GERENTE", "ADMINISTRADOR"],
  // Dueño, 17/12 y 29/12/2026 (DEC-VEN-182 y 192): permiso propio. De fábrica lo tiene quien hoy puede vender (a nadie se le corta, A-112 punto 23); cada empresa lo saca.
  "cortesias.dar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Ver quién regaló qué: aparte de darlas. SUPUESTO (DEC-VEN-194): el operador no.
  "informe_de_cortesias.ver": ["GERENTE", "ADMINISTRADOR"],
  "cuentas.abrir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.agregar_linea": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.cerrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.anular_linea": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuentas.anular": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Dueño, 30/12/2026 (DEC-CAJ-182): con la cuenta mostrada, quitar lo hace quien tiene este permiso; el operador no.
  "cuentas.anular_mostrada": ["GERENTE", "ADMINISTRADOR"],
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

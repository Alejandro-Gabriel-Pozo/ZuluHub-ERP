import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_CAJA = {
  // E0-T1 (e0-cimientos-especificacion §3.1). Los tres módulos están `en_desarrollo`: el guard rechaza todo antes de
  // mirar esta tabla, así que estas filas no dan permiso a nadie hasta que E3, E3b y E4 los construyan. Roles fijos
  // (decisión 18); el operador hace el cierre del día (161) y anula y corrige con todo auditado (155).
  // Caja (e3 §3.8 y e3b §4.7; fuente de cada fila: `e0-cimientos-especificacion.md` §3.1.1). Las cajas adicionales las
  // habilita el plan y las crea el gerente (decisión 124).
  // DEC-AUD-015: el arqueo ciego lo enciende el gerente (delegable).
  "caja.configurar": ["GERENTE"],
  "cajas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Bajar la caja del día a Excel (DEC-CAJ-191): gerente y administrador; delegable a un rol propio.
  "cajas.exportar": ["GERENTE", "ADMINISTRADOR"],
  "cajas.crear": ["GERENTE"],
  "cajas.reactivar": ["GERENTE"],
  "cajas.desactivar": ["GERENTE"],
  "cajas.editar": ["GERENTE", "ADMINISTRADOR"],
  // Medios de pago y cuentas de cobro (decisión 124); `medios_de_pago.editar` cubre elegir qué datos opcionales
  // pide cada medio (decisión 129, SUPUESTO (DEC-0056) S-2).
  "medios_de_pago.crear": ["GERENTE", "ADMINISTRADOR"],
  "medios_de_pago.editar": ["GERENTE", "ADMINISTRADOR"],
  "medios_de_pago.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "medios_de_pago.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "cuentas_de_cobro.crear": ["GERENTE", "ADMINISTRADOR"],
  "cuentas_de_cobro.editar": ["GERENTE", "ADMINISTRADOR"],
  "cuentas_de_cobro.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "cuentas_de_cobro.desactivar": ["GERENTE", "ADMINISTRADOR"],
  // Sesiones de caja: decisión 123 (fondo declarado) y 145 (el operador debe poder abrirla). Iniciar y cancelar el
  // cierre: la 123 no los menciona, lo confirma E3.
  "sesiones_caja.abrir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "sesiones_caja.iniciar_cierre": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "sesiones_caja.cancelar_cierre": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "sesiones_caja.cerrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Sobre lo de OTRA persona (dueño, 29/12/2026, DEC-CAJ-173): de fábrica no las tiene el operador; delegables.
  "sesiones_caja.cerrar_de_otros": ["GERENTE", "ADMINISTRADOR"],
  "sesiones_caja.cancelar_cierre_de_otros": ["GERENTE", "ADMINISTRADOR"],
  // Movimientos manuales (decisión 123): el ajuste es de quien administra o gerencia; el operador anula solo lo suyo
  // (lo valida el caso de uso).
  "movimientos_caja.registrar_manual": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "movimientos_caja.ajustar": ["GERENTE", "ADMINISTRADOR"],
  "movimientos_caja.anular": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "movimientos_caja.anular_de_otros": ["GERENTE", "ADMINISTRADOR"],
  // e3b §4.7 y decisión 161: los tres roles.
  "cobros.corregir_medio": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cobros.corregir_medio_de_otros": ["GERENTE", "ADMINISTRADOR"],
  "declaraciones_de_total.registrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Toda salida de dinero sin compra, también en efectivo y el egreso manual (DEC-CAJ-131): gerente y administrador por defecto; un rol propio se la puede dar a un empleado. El ingreso manual sigue con `movimientos_caja.registrar_manual`.
  "salidas_de_dinero.registrar": ["GERENTE", "ADMINISTRADOR"],
  // Devolver dinero de un cobro de ticket por el medio que corresponde, y anular esa devolución (dueño, 26/11/2026, DEC-VEN-004): gerente y administrador, sin piso, delegable.
  "devoluciones.registrar": ["GERENTE", "ADMINISTRADOR"],
  // Devolver dinero de un ticket facturado SIN la nota de crédito que lo respalde (dueño, 17/12/2026, C2): solo el gerente, cerrado por defecto y delegable. Lleva motivo obligatorio y deja quién, cuándo y cuánto.
  "devoluciones.registrar_sin_nota_de_credito": ["GERENTE"],
  // Ingreso de dinero a la caja sin ticket (PR-E1, brief de Diseño 08/12/2026): los mismos roles que cobrar un ticket. Anularlo exige `movimientos_caja.anular` (el operador, solo lo suyo).
  "ingresos_de_dinero.registrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // La caja fuerte (E1a, DEC-CAJ-128; dueño, 22/12/2026): nacen cerrados en gerente y administrador, delegables. `traspasar` autoriza por sí solo la pata de caja.
  "caja_fuerte.ver": ["GERENTE", "ADMINISTRADOR"],
  "caja_fuerte.traspasar": ["GERENTE", "ADMINISTRADOR"],
  "caja_fuerte.administrar": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["caja"]["acciones"],
  readonly RolDeEmpresa[]
>;

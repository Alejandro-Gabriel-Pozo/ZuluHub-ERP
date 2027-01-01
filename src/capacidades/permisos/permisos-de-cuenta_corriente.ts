import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_CUENTA_CORRIENTE = {
  // CC-1 (brief PR-CC-1 §4; decisión del dueño: habilita «solo gerente o administrador», sin piso `SOLO_GERENTE`: el gerente puede delegarlo en un rol propio).
  // El cajero y el operador no habilitan ni ven la cuenta: lo reciben, si el dueño lo decide, en CC-2 y CC-5 (SUPUESTO (DEC-1220) CC-1 para `ver`).
  "cuenta_corriente.ver": ["GERENTE", "ADMINISTRADOR"],
  "cuenta_corriente.administrar": ["GERENTE", "ADMINISTRADOR"],
  // CC-2 (brief PR-CC-2 §1.6; SUPUESTO (DEC-CCL-001)): cerrar a nombre de un cliente lo hacen los roles que hoy cierran cuentas (el cajero incluido); aprobar un exceso del límite,
  // gerente y administrador, delegable en un rol propio (sin piso `SOLO_GERENTE`).
  "cuenta_corriente.cargar_a_cuenta": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuenta_corriente.aprobar_exceso": ["GERENTE", "ADMINISTRADOR"],
  // CC-5 (C3 del dueño, 26/11/2026): ver el saldo y el crédito de UN cliente al venderle a cuenta: los mismos roles que cargan a cuenta (el cajero incluido).
  "cuenta_corriente.consultar_al_vender": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // T1b (CC-013 del dueño, dueño 05/12/2026; nombres DEC-CCL-014): cobrar a cuenta lo hace quien está en la caja (el operador incluido; además exige `ingresos_de_dinero.registrar`);
  // deshacer la aplicación de un saldo a favor y anular una cobranza, gerente y administrador. Aplicarlo, también recepción (dueño, 29/12/2026, A-119).
  "cuenta_corriente.cobrar_a_cuenta": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuenta_corriente.aplicar_saldo_a_favor": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "cuenta_corriente.deshacer_saldo_a_favor": ["GERENTE", "ADMINISTRADOR"],
  "cuenta_corriente.anular_cobranza_a_cuenta": ["GERENTE", "ADMINISTRADOR"],
  // Dueño, 31/12/2026: deshacer lo que una seña cubrió de una factura. Nace cerrado (solo el gerente) y se puede delegar en un rol propio.
  "cuenta_corriente.deshacer_sena_aplicada": ["GERENTE"],
  // C (dueño, 18/12/2026, «Si»; DEC-CCL-023): compensar las dos cuentas de una parte (cliente y proveedor) y anular una compensación: gerente y administrador, delegable en un rol propio.
  "cuenta_corriente.compensar": ["GERENTE", "ADMINISTRADOR"],
  // 0277 (dueño, 29/12/2026, A-115): cargar y anular lo que un cliente ya debía al empezar: gerente y administrador (DEC-CCL-054, supuesto del orquestador).
  "cuenta_corriente.cargar_saldo_inicial": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["cuenta_corriente"]["acciones"],
  readonly RolDeEmpresa[]
>;

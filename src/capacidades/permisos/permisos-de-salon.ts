import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_SALON = {
  // E7 (spec §3.13, PP-2 decidido por el padre el 10/11/2026): unir, dividir, cambiar de mesa, enviar a cocina e imprimir, los tres roles con todo
  // auditado (como la decisión 155); armar el plano de mesas y las impresoras, el gerente y el administrador (el operador solo las mira).
  "mesas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "mesas.crear": ["GERENTE", "ADMINISTRADOR"],
  "mesas.editar": ["GERENTE", "ADMINISTRADOR"],
  "mesas.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "mesas.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "salon.cambiar_mesa": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "salon.unir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "salon.dividir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // No cobrar lo que se pidió es plata que no entra: gerente y administrador, delegable (dueño, 24/12/2026, hoja 8, punto 6).
  "salon.cerrar_sin_consumo": ["GERENTE", "ADMINISTRADOR"],
  // Reserva de mesa: SUPUESTO (DEC-RES-231). Quien atiende reserva y cancela, como en Turnos; configurar, gerente y administrador.
  "salon.reservar_mesa": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "salon.cancelar_reserva_de_mesa": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "salon.configurar_reservas_de_mesa": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["salon"]["acciones"],
  readonly RolDeEmpresa[]
>;

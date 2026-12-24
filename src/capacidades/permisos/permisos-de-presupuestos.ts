import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

/**
 * Quién tiene cada permiso de Presupuestos: gerente y administrador, delegables por rol (SUPUESTO (DEC-VEN-117), a confirmar por el dueño). No hay permiso de «enviar»: sin firma no se envía, y
 * firmar llega con la firma (P4). El módulo está `en_desarrollo`: el guard rechaza todo y hoy no dan nada a nadie.
 */
export const PERMISOS_DE_PRESUPUESTOS = {
  "presupuestos.ver": ["GERENTE", "ADMINISTRADOR"],
  "presupuestos.preparar": ["GERENTE", "ADMINISTRADOR"],
  // Precio a mano o descuento en un renglón (dueño, DEC-VEN-124): sin esto, «preparar» se saltearía la regla del precio de Reservas.
  "presupuestos.ajustar_precio": ["GERENTE", "ADMINISTRADOR"],
  "presupuestos.registrar_respuesta": ["GERENTE", "ADMINISTRADOR"],
  "presupuestos.anular": ["GERENTE", "ADMINISTRADOR"],
  // La plantilla: por omisión solo el gerente y se puede delegar (0241 sacó el piso de 0223; DEC-VEN-126).
  "presupuestos.configurar_documento": ["GERENTE"],
  // Los datos de cobro y de firma que se imprimen: solo el gerente, no se delega (piso SOLO_GERENTE de 0241).
  "presupuestos.cambiar_datos_de_cobro": ["GERENTE"],
  // Firmar y marcar como enviado: gerente y administrador, delegable por rol (DEC-VEN-127, a confirmar por el dueño).
  "presupuestos.emitir": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["presupuestos"]["acciones"],
  readonly RolDeEmpresa[]
>;

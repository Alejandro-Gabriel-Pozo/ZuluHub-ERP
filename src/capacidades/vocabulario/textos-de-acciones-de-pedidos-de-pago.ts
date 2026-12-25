import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/**
 * Los nombres de las cuatro acciones del pedido de pago a Administración (`roles.accion.pedidos_de_pago.*`), aparte de `textos-de-acciones-de-roles.ts` para que ese archivo no pase el tope de líneas. Son
 * PROVISIONALES: los aceptó el orquestador (delegación fila 173) sobre el inventario de la sesión y no se dan por aprobados por el dueño; fuente DEC-COM-196, pendiente de su OK.
 * Excepción: el dueño aprobó el nombre de `configurar` («Elegir a quién se piden los pagos») el 22/12/2026 (DEC-COM-208); ese no es provisional.
 */
const FUENTE = { decision: "DEC-COM-196" } as const;
const nombre = (porDefecto: string) => nombreDeAccionDeRol(porDefecto, undefined, FUENTE);

export const TEXTOS_DE_ACCIONES_DE_PEDIDOS_DE_PAGO = {
  "roles.accion.pedidos_de_pago.enviar": nombre("Pedir el pago de facturas a Administración"),
  "roles.accion.pedidos_de_pago.ver": nombre("Ver los pedidos de pago"),
  "roles.accion.pedidos_de_pago.anular": nombre("Anular un pedido de pago"),
  "roles.accion.pedidos_de_pago.configurar": nombre("Elegir a quién se piden los pagos"),
  // Texto PROPUESTO, pendiente del OK del dueño (DEC-COM-251).
  "roles.accion.cuentas_de_proveedor.gestionar": nombreDeAccionDeRol(
    "Ver, cargar y confirmar el CBU de los proveedores",
    undefined,
    { decision: "DEC-COM-251" },
  ),
} as const;

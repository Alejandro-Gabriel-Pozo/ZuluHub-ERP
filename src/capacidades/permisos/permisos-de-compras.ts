import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

export const PERMISOS_DE_COMPRAS = {
  // Compras (P-3, DECIDIDO por el padre el 10/11/2026, corregible): el operador carga la compra y la factura y pide
  // puntos de venta o comprobantes; no paga, no anula, no corrige ni configura. Aprobar la ficha es de quien administra
  // (D111); el nivel de operación es solo del gerente.
  "proveedores.editar_ficha": ["GERENTE", "ADMINISTRADOR"],
  "proveedores.pedir_ficha": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "recepciones.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "recepciones.registrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "recepciones.anular": ["GERENTE", "ADMINISTRADOR"],
  "recepciones.confirmar": ["GERENTE", "ADMINISTRADOR"],
  "comprobantes_de_proveedor.anular": ["GERENTE", "ADMINISTRADOR"],
  "conciliaciones.ver": ["GERENTE", "ADMINISTRADOR"],
  "conciliaciones.conciliar": ["GERENTE", "ADMINISTRADOR"],
  "conciliaciones.anular": ["GERENTE", "ADMINISTRADOR"],
  "comprobantes_de_proveedor.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "comprobantes_de_proveedor.registrar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "comprobantes_de_proveedor.pagar": ["GERENTE", "ADMINISTRADOR"],
  "comprobantes_de_proveedor.anular_pago": ["GERENTE", "ADMINISTRADOR"],
  "comprobantes_de_proveedor.reemplazar": ["GERENTE", "ADMINISTRADOR"],
  // Órdenes de compra (N4, decisión del dueño del 16/11/2026): crear, pedir, cerrar y anular una orden es de quien administra o gerencia, no del operador; mirarla es de los tres
  // (el operador la ve sin precios: los precios piden además `costos.ver`).
  "ordenes_de_compra.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "ordenes_de_compra.crear": ["GERENTE", "ADMINISTRADOR"],
  "ordenes_de_compra.pedir": ["GERENTE", "ADMINISTRADOR"],
  "ordenes_de_compra.cerrar": ["GERENTE", "ADMINISTRADOR"],
  "ordenes_de_compra.anular": ["GERENTE", "ADMINISTRADOR"],
  // Devoluciones de mercadería al proveedor (N4): mirarlas es de los tres roles (como la orden); devolver y anular una devolución es de quien administra o gerencia. SUPUESTO a confirmar por el dueño (16/11/2026, DEC-0712).
  "devoluciones_a_proveedor.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "devoluciones_a_proveedor.registrar": ["GERENTE", "ADMINISTRADOR"],
  "devoluciones_a_proveedor.anular": ["GERENTE", "ADMINISTRADOR"],
  // Notas de crédito del proveedor (N4, comprobante sin saldo): cargarlas y anularlas es de quien administra o gerencia; verlas, de los tres roles. SUPUESTO a confirmar por el dueño (16/11/2026, DEC-0713).
  "notas_de_credito_de_proveedor.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "notas_de_debito_de_proveedor.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "notas_de_credito_de_proveedor.registrar": ["GERENTE", "ADMINISTRADOR"],
  "notas_de_debito_de_proveedor.registrar": ["GERENTE", "ADMINISTRADOR"],
  "notas_de_credito_de_proveedor.anular": ["GERENTE", "ADMINISTRADOR"],
  "notas_de_debito_de_proveedor.anular": ["GERENTE", "ADMINISTRADOR"],
  // Diferencias de la conciliación de tres vías (N4): verlas y resolverlas es de quien administra o gerencia. SUPUESTO a confirmar por el dueño (16/11/2026, DEC-0710).
  "diferencias_de_compra.ver": ["GERENTE", "ADMINISTRADOR"],
  "diferencias_de_compra.resolver": ["GERENTE", "ADMINISTRADOR"],
  "compras.configurar": ["GERENTE"],
  // Las tolerancias de las diferencias de compra (dueño, 06/12/2026): gerente y administrador. `compras.configurar` NO se ensancha: también guarda el nivel de compras (la perilla de tres vías).
  "compras.configurar_tolerancias": ["GERENTE", "ADMINISTRADOR"],
  "compras.corregir": ["GERENTE", "ADMINISTRADOR"],
  // Exportar compras a Excel (dueño, 25/11/2026, pregunta 4): quien administra o gerencia, y además `costos.ver` (la consulta exige las dos; el archivo lleva importes).
  "compras.exportar": ["GERENTE", "ADMINISTRADOR"],
  // Rubros de gasto y gastos (dueño, 03/12/2026; tramos GS-1 y GS-2; DEC-COM-025): crear y desactivar rubros, mirar, registrar y anular un gasto son de quien administra o gerencia; el operador no ve «Gastos» ni «Rubros de gasto».
  "rubros_de_gasto.administrar": ["GERENTE", "ADMINISTRADOR"],
  // Ver los rubros ACTIVOS, solo lectura (dueño, 04/12/2026, «opción A»; GS-CAJA): el operador los ve para elegir el rubro de una «Salida de dinero»; crear y desactivar siguen siendo de quien administra o gerencia.
  "rubros_de_gasto.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "gastos.ver": ["GERENTE", "ADMINISTRADOR"],
  "gastos.registrar": ["GERENTE", "ADMINISTRADOR"],
  "gastos.anular": ["GERENTE", "ADMINISTRADOR"],
  "gastos.ajustar_imputacion": ["GERENTE", "ADMINISTRADOR"],
  // La cuenta del proveedor (CP-5, DEC-COM-075): ajustar a mano su saldo y anular el ajuste; solo gerente y administrador (decisión del dueño del 20/11/2026).
  "cuenta_de_proveedor.ajustar": ["GERENTE", "ADMINISTRADOR"],
  // El pedido de pago a Administración por correo (tramo 2 del circuito de pagos; SUPUESTO (DEC-COM-196)): gerente y administrador las traen por defecto (DEC-COM-198, dueño 17/12/2026, vía Padre: el empleado carga la factura y no pide pagos).
  "pedidos_de_pago.enviar": ["GERENTE", "ADMINISTRADOR"],
  "pedidos_de_pago.ver": ["GERENTE", "ADMINISTRADOR"],
  "pedidos_de_pago.anular": ["GERENTE", "ADMINISTRADOR"],
  "pedidos_de_pago.configurar": ["GERENTE", "ADMINISTRADOR"],
  // La cuenta del proveedor (0281; dueño, 25/12/2026, supuesto a confirmar): ver los números del CBU, cargarlo, confirmarlo y marcar un problema. Delegable.
  "cuentas_de_proveedor.gestionar": ["GERENTE", "ADMINISTRADOR"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["compras"]["acciones"],
  readonly RolDeEmpresa[]
>;

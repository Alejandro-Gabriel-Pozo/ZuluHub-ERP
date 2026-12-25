/**
 * El módulo de compras, en su archivo para que `catalogo.ts` no pase el tope de líneas (`CATALOGO_DE_MODULOS` lo suma por su clave). Misma forma que cualquier módulo: la
 * comprueba el `satisfies` de `CATALOGO_DE_MODULOS`.
 *
 * Compras (E9-T1; `e9-compras-especificacion.md` §3.0 y §3.9): ficha de compra del proveedor, recepción y factura
 * (N1 y N2), pago mínimo y corrección. Nace `en_desarrollo` hasta E9-T12. `usaSiExiste: ["stock"]`: sin stock activo
 * registra compras y facturas sin entrada de stock (S-9). `costos.ver` es de stock (E5-T10), no de acá. Las acciones
 * de N3 y N4 (órdenes, conciliaciones, notas de crédito, devoluciones) las declaran T13 y T14. Criterio de efectos:
 * mirar es `LECTURA`; anular una compra o un pago cierra lo ya iniciado; cargar, pagar, corregir, configurar y pedir
 * o editar la ficha crean o amplían.
 */
export const MODULO_DE_COMPRAS = {
  estado: "disponible",
  obligatorio: false,
  requiere: ["administracion", "clientes", "catalogo"],
  usaSiExiste: ["stock"],
  datosRequeridos: [],
  implementadoPor: ["modulos/compras"],
  acciones: {
    "proveedores.editar_ficha": { capacidad: null, efecto: "CREA_AMPLIA" },
    "proveedores.pedir_ficha": { capacidad: null, efecto: "CREA_AMPLIA" },
    "recepciones.ver": { capacidad: null, efecto: "LECTURA" },
    "recepciones.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "recepciones.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "recepciones.confirmar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "conciliaciones.ver": { capacidad: null, efecto: "LECTURA" },
    "conciliaciones.conciliar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "conciliaciones.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "comprobantes_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
    "comprobantes_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "comprobantes_de_proveedor.pagar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "comprobantes_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "comprobantes_de_proveedor.anular_pago": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "comprobantes_de_proveedor.reemplazar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "ordenes_de_compra.ver": { capacidad: null, efecto: "LECTURA" },
    "ordenes_de_compra.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ordenes_de_compra.pedir": { capacidad: null, efecto: "CREA_AMPLIA" },
    "ordenes_de_compra.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "ordenes_de_compra.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "devoluciones_a_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
    "devoluciones_a_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "devoluciones_a_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "notas_de_credito_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
    "notas_de_debito_de_proveedor.ver": { capacidad: null, efecto: "LECTURA" },
    "notas_de_credito_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "notas_de_debito_de_proveedor.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "notas_de_credito_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "notas_de_debito_de_proveedor.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "diferencias_de_compra.ver": { capacidad: null, efecto: "LECTURA" },
    "diferencias_de_compra.resolver": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "compras.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "compras.configurar_tolerancias": { capacidad: null, efecto: "CREA_AMPLIA" },
    "compras.corregir": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Exportar a Excel (dueño, 25/11/2026): mirar y bajar un archivo; no crea ni cierra nada de compras (la auditoría es un registro, no un efecto de negocio).
    "compras.exportar": { capacidad: null, efecto: "LECTURA" },
    // Rubros de gasto (dueño, 03/12/2026; tramo GS-1): crear y desactivar los rubros con los que se imputan los gastos. `gastos.ver`, `gastos.registrar` y `gastos.anular` (nombres ya aprobados por el dueño; GS-2) son los de la factura de un gasto: mirar la lista y la ficha, registrar uno «a pagar» y anularlo.
    "rubros_de_gasto.administrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // Ver los rubros activos (GS-CAJA; dueño, 04/12/2026, opción A): quien carga una salida de dinero elige el rubro sin poder crearlos ni desactivarlos.
    "rubros_de_gasto.ver": { capacidad: null, efecto: "LECTURA" },
    "gastos.ver": { capacidad: null, efecto: "LECTURA" },
    "gastos.registrar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "gastos.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "gastos.ajustar_imputacion": { capacidad: null, efecto: "CREA_AMPLIA" },
    // La cuenta del proveedor (CP-5, DEC-COM-075): ajustar a mano el saldo (asiento `AJUSTE_DE_SALDO` ±) y anular el ajuste con el espejo; el pedido de ver saldos usa `comprobantes_de_proveedor.pagar`.
    "cuenta_de_proveedor.ajustar": { capacidad: null, efecto: "CREA_AMPLIA" },
    // El pedido de pago a Administración por correo (tramo 2 del circuito de pagos; DEC-COM-196): enviar crea el pedido (y el correo), anular lo cierra con un espejo, configurar fija el destinatario.
    "pedidos_de_pago.enviar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "pedidos_de_pago.ver": { capacidad: null, efecto: "LECTURA" },
    "pedidos_de_pago.anular": { capacidad: null, efecto: "COMPLETA_CIERRA" },
    "pedidos_de_pago.configurar": { capacidad: null, efecto: "CREA_AMPLIA" },
    "cuentas_de_proveedor.gestionar": { capacidad: null, efecto: "CREA_AMPLIA" },
  },
} as const;

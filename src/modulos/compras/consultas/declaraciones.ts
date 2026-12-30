import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";

/**
 * Las consultas por pantalla de compras (ADR-005; E9 §3.10) y la acción que cada una exige al guard (cruce X1). Todas filtran por la empresa del contexto,
 * que resuelve el servidor. Mirar compras y proveedores es de los tres roles; los costos por unidad (`proveedoresDelProducto`) piden además `costos.ver`
 * (E5): sin ella no se ven costos. `proveedoresDelProducto` pide dos acciones, así que su declaración lista la propia (`recepciones.ver`) y la consulta suma `costos.ver`, que es de stock.
 */
export const DECLARACIONES_DE_CONSULTAS = {
  fichaDelProveedorParaCompras: { accion: "recepciones.ver" },
  comprobantesDelProveedor: { accion: "comprobantes_de_proveedor.ver" },
  listarCompras: { accion: "recepciones.ver" },
  fichaDeCompra: { accion: "recepciones.ver" },
  comprasSinPrecio: { accion: "recepciones.ver" },
  productosParaComprar: { accion: "recepciones.ver" },
  cotizarCompra: { accion: "recepciones.registrar" },
  nivelParaComprar: { accion: "recepciones.registrar" },
  cotizarFactura: { accion: "comprobantes_de_proveedor.registrar" },
  avisosAlCargarLaFactura: { accion: "comprobantes_de_proveedor.registrar" },
  proveedoresDelProducto: { accion: "recepciones.ver" },
  proponerConciliacion: { accion: "conciliaciones.ver" },
  listarRecepcionesSeparadas: { accion: "recepciones.ver" },
  fichaDeRecepcionSeparada: { accion: "recepciones.ver" },
  listarFacturasSeparadas: { accion: "comprobantes_de_proveedor.ver" },
  fichaDeFacturaSeparada: { accion: "comprobantes_de_proveedor.ver" },
  conciliacionesDeFactura: { accion: "conciliaciones.ver" },
  listarOrdenes: { accion: "ordenes_de_compra.ver" },
  obtenerOrden: { accion: "ordenes_de_compra.ver" },
  listarDevoluciones: { accion: "devoluciones_a_proveedor.ver" },
  obtenerDevolucion: { accion: "devoluciones_a_proveedor.ver" },
  motivosDeDevolucion: { accion: "devoluciones_a_proveedor.registrar" },
  comprasParaDevolver: { accion: "devoluciones_a_proveedor.registrar" },
  listarNotasDeCredito: { accion: "notas_de_credito_de_proveedor.ver" },
  obtenerNotaDeCredito: { accion: "notas_de_credito_de_proveedor.ver" },
  queHayQueDeshacerAntes: { accion: "comprobantes_de_proveedor.reemplazar" },
  queHayQueDeshacerAntesDeCambiarElComprobante: { accion: "comprobantes_de_proveedor.reemplazar" },
  listarNotasDeDebito: { accion: "notas_de_debito_de_proveedor.ver" },
  obtenerNotaDeDebito: { accion: "notas_de_debito_de_proveedor.ver" },
  notasDeLaFactura: { accion: "notas_de_credito_de_proveedor.ver" },
  listarDiferencias: { accion: "diferencias_de_compra.ver" },
  obtenerTolerancias: { accion: "diferencias_de_compra.ver" },
  comprobantesConDiferenciasSinResolver: { accion: "comprobantes_de_proveedor.pagar" },
  listarDocumentosVinculables: { accion: "diferencias_de_compra.resolver" },
  nivelDeCompras: { accion: "compras.configurar" },
  listarRubrosDeGasto: { accion: "rubros_de_gasto.administrar" },
  listarRubrosActivos: { accion: "rubros_de_gasto.ver" },
  listarNombresDeRubros: { accion: "rubros_de_gasto.ver" },
  // Los adjuntos (0195): la acción es la mínima (ver una factura); `guarda-de-adjuntos.ts` suma las del objetivo (un gasto pide `gastos.ver`, un pago `comprobantes_de_proveedor.pagar`).
  listarAdjuntos: { accion: "comprobantes_de_proveedor.ver" },
  descargarAdjunto: { accion: "comprobantes_de_proveedor.ver" },
  // El pedido de pago a Administración (0196): las tres piden `pedidos_de_pago.ver` y alcance sobre TODAS.
  listarPedidosDePago: { accion: "pedidos_de_pago.ver" },
  obtenerPedidoDePago: { accion: "pedidos_de_pago.ver" },
  destinatarioDePedidos: { accion: "pedidos_de_pago.ver" },
  // La pregunta al registrar un pago: en qué pedido activo está la factura.
  pedidoActivoDeLaFactura: { accion: "comprobantes_de_proveedor.pagar" },
  pedidosActivosDeLasFacturas: { accion: "comprobantes_de_proveedor.pagar" },
  // La cuenta bancaria del proveedor (0281): los números solo con su permiso; el estado, para avisar.
  cuentaBancariaDelProveedor: { accion: "cuentas_bancarias.gestionar" },
  estadoDeLaCuentaBancaria: { accion: "comprobantes_de_proveedor.ver" },
  proveedoresConCuentaBancaria: { accion: "comprobantes_de_proveedor.ver" },
  // Lo que se ofrece cubrir al cargar una nota de crédito.
  devolucionesPendientesDeNota: { accion: "notas_de_credito_de_proveedor.registrar" },
  // El paso previo a enviar: lo que se puede pedir de un proveedor; por eso pide `enviar` (y alcance sobre TODAS).
  facturasPediblesDelProveedor: { accion: "pedidos_de_pago.enviar" },
  // Las respuestas por correo a un pedido (0206, tramo 4): lo mismo, `pedidos_de_pago.ver` y alcance sobre TODAS.
  listarRespuestasDePedidos: { accion: "pedidos_de_pago.ver" },
  // El rastro de una factura (dueño, 17/12/2026): pide lo mismo que ver la factura; qué ve cada rol lo decide `armarElRastro`.
  rastroDeLaFactura: { accion: "comprobantes_de_proveedor.ver" },
  listarGastos: { accion: "gastos.ver" },
  fichaDeGasto: { accion: "gastos.ver" },
  facturasAbiertasDelProveedor: { accion: "comprobantes_de_proveedor.pagar" },
  anticiposSinFacturaAplicada: { accion: "comprobantes_de_proveedor.pagar" },
  aplicacionesAlComprobante: { accion: "comprobantes_de_proveedor.pagar" },
  pagosDeUnProveedor: { accion: "comprobantes_de_proveedor.pagar" },
  retencionesConDatosIncompletos: { accion: "comprobantes_de_proveedor.pagar" },
  listarRubrosParaGasto: { accion: "gastos.registrar" },
  salidasCandidatasParaUnGasto: { accion: "gastos.ver" },
  cotizarGasto: { accion: "gastos.registrar" },
  // Pendientes de datos fiscales: solo quien puede confirmarlos.
  comprobantesSinConfirmar: { accion: "compras.corregir" },
  // El libro lleva importes y se baja a Excel: además de la propia exige `costos.ver` (la consulta la pide con `leer`), como la exportación de compras.
  libroIvaCompras: { accion: "compras.exportar" },
  // El informe de gasto lleva importes: además de la propia exige `costos.ver` (la consulta la pide con el lector). El Excel suma `compras.exportar`.
  gastoPorRubroSucursalYMes: { accion: "gastos.ver" },
  exportarGastoPorRubroSucursalYMes: { accion: "compras.exportar" },
} as const satisfies Record<string, DeclaracionDeCaso>;

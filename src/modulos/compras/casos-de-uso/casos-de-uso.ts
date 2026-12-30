import {
  armarAnularAdjunto,
  armarConfirmarSubidaDeAdjunto,
  armarPedirSubidaDeAdjunto,
} from "./adjuntos";
import { armarLeerPedidoParaDescargar } from "./leer-pedido-para-descargar";
import { armarMarcarPedidoPorOtroMedio } from "./marcar-pedido-por-otro-medio";
import {
  armarCargarCuentaBancaria,
  armarConfirmarCuentaBancaria,
  armarMarcarCuentaConProblema,
} from "./cuentas-bancarias";
import { armarReintentarAvisoDeCambio } from "./enviar-aviso-de-cambio";
import {
  armarEnviarDatosDeTransferencia,
  armarReenviarPedidoDePago,
} from "./reenviar-pedido-de-pago";
import { armarDescargarAdjuntoRecibido } from "./descargar-adjunto-recibido";
import { armarAnularCompra } from "./anular-compra";
import { armarActualizarPedidoDePago } from "./actualizar-el-pedido-de-pago";
import { armarEnviarPedidoDePago } from "./enviar-pedido-de-pago";
import {
  armarAnularPedidoDePago,
  armarCerrarPedidoDePago,
  armarConfigurarDestinatarioDePedidos,
} from "./pedidos-de-pago";
import { armarCorregirCompra } from "./correcciones";
import { armarCorregirLoRecibido } from "./corregir-lo-recibido";
import { armarTomarElCosto } from "./tomar-el-costo";
import { armarConfirmarDatosFiscales } from "./confirmar-datos-fiscales";
import { armarCorregirCostoRecibido } from "./corregir-costo-recibido";
import { armarExportarCompras } from "./exportar-compras";
import { armarAnularPago, armarDeclararPago } from "./pagos";
import { armarDeclararPagoACuenta, armarRegistrarAnticipoAProveedor } from "./pago-a-cuenta";
import { armarAnularPagoACuenta } from "./anular-pago-a-cuenta";
import { armarAnularReintegro, armarRegistrarReintegroDeProveedor } from "./reintegro-de-proveedor";
import {
  armarAjustarSaldoDeProveedor,
  armarAnularAjusteDeSaldo,
} from "./ajustar-saldo-de-proveedor";
import {
  armarAplicarAnticipoAFactura,
  armarDeshacerAplicacionDeAnticipo,
} from "./aplicar-anticipo";
import { armarAnularRetencionDePago, armarCompletarDatosDeRetencion } from "./retenciones-de-pago";
import { armarConfigurarCompras } from "./configuracion";
import { armarRegistrarGasto } from "./registrar-gasto";
import { armarCrearRubroDeGasto, armarDesactivarRubroDeGasto } from "./rubros-de-gasto";
import { armarAnularConciliacion, armarConciliarFactura } from "./conciliar-factura";
import { armarAjustarImputacionDeGasto } from "./ajustar-imputacion-de-gasto";
import { armarAnularGasto } from "./anular-gasto";
import { armarAnularMarcaDeSalida } from "./anular-marca-de-salida";
import { armarMarcarSalidaConGasto } from "./marcar-salida-con-gasto";
import { armarAnularFactura } from "./anular-factura";
import { armarRegistrarFactura } from "./registrar-factura";
import { armarAnularRecepcionPendiente, armarConfirmarRecepcion } from "./confirmar-recepcion";
import { armarRegistrarRecepcion } from "./registrar-recepcion";
import { armarCrearOrden, armarEditarOrden } from "./ordenes";
import { armarCambiarElComprobanteDeLaCompra } from "./cambiar-comprobante-de-la-compra";
import { armarCargarLaFacturaDeLaCompra } from "./cargar-factura-de-la-compra";
import { armarReemplazarFactura } from "./reemplazar-factura";
import { armarAnularNotaDeCredito, armarRegistrarNotaDeCredito } from "./notas-de-credito";
import { armarAnularNotaDeDebito, armarRegistrarNotaDeDebito } from "./notas-de-debito";
import { armarAnularDevolucion, armarDevolverAlProveedor } from "./devoluciones";
import { armarConfigurarTolerancias, armarResolverDiferencia } from "./diferencias";
import {
  armarCambiarLoPedidoDeUnaDiferencia,
  armarVincularDocumentoDeDiferencia,
} from "./vinculos-de-diferencias";
import { armarAnularOrden, armarCerrarOrden, armarPedirOrden } from "./ordenes-de-estado";
import { armarRegistrarCompra, armarRegistrarCompraConFactura } from "./registrar-compra";
import type { DependenciasDeReintegros } from "./libro-de-reintegros";
import type { DECLARACIONES } from "./declaraciones";
import {
  armarAgregarComprobante,
  armarAgregarPuntoDeVenta,
  armarDejarDeUsarComprobante,
  armarDejarDeUsarPuntoDeVenta,
  armarPedirComprobante,
  armarPedirPuntoDeVenta,
  armarResolverPedido,
} from "./ficha";

/**
 * Los casos de uso de compras, listos para que la composición los ofrezca. El `satisfies` exige que sean EXACTAMENTE los que declara `DECLARACIONES` (qué acción
 * exige cada uno y cómo se repite): uno nuevo sin declarar, o una declaración sin caso de uso, no compila.
 */
export function crearCasosDeUsoDeCompras(dependencias: DependenciasDeReintegros) {
  return {
    agregarPuntoDeVenta: armarAgregarPuntoDeVenta(dependencias),
    dejarDeUsarPuntoDeVenta: armarDejarDeUsarPuntoDeVenta(dependencias),
    agregarComprobante: armarAgregarComprobante(dependencias),
    dejarDeUsarComprobante: armarDejarDeUsarComprobante(dependencias),
    pedirPuntoDeVenta: armarPedirPuntoDeVenta(dependencias),
    pedirComprobante: armarPedirComprobante(dependencias),
    resolverPedido: armarResolverPedido(dependencias),
    registrarCompra: armarRegistrarCompra(dependencias),
    registrarCompraConFactura: armarRegistrarCompraConFactura(dependencias),
    registrarRecepcion: armarRegistrarRecepcion(dependencias),
    confirmarRecepcion: armarConfirmarRecepcion(dependencias),
    anularRecepcionPendiente: armarAnularRecepcionPendiente(dependencias),
    registrarFactura: armarRegistrarFactura(dependencias),
    anularFactura: armarAnularFactura(dependencias),
    reemplazarFactura: armarReemplazarFactura(dependencias),
    cambiarElComprobanteDeLaCompra: armarCambiarElComprobanteDeLaCompra(dependencias),
    cargarLaFacturaDeLaCompra: armarCargarLaFacturaDeLaCompra(dependencias),
    conciliarFactura: armarConciliarFactura(dependencias),
    anularConciliacion: armarAnularConciliacion(dependencias),
    crearOrden: armarCrearOrden(dependencias),
    editarOrden: armarEditarOrden(dependencias),
    pedirOrden: armarPedirOrden(dependencias),
    cerrarOrden: armarCerrarOrden(dependencias),
    anularOrden: armarAnularOrden(dependencias),
    registrarNotaDeCredito: armarRegistrarNotaDeCredito(dependencias),
    anularNotaDeCredito: armarAnularNotaDeCredito(dependencias),
    registrarNotaDeDebito: armarRegistrarNotaDeDebito(dependencias),
    anularNotaDeDebito: armarAnularNotaDeDebito(dependencias),
    devolverAlProveedor: armarDevolverAlProveedor(dependencias),
    anularDevolucion: armarAnularDevolucion(dependencias),
    configurarTolerancias: armarConfigurarTolerancias(dependencias),
    resolverDiferencia: armarResolverDiferencia(dependencias),
    vincularDocumentoDeDiferencia: armarVincularDocumentoDeDiferencia(dependencias),
    cambiarLoPedidoDeUnaDiferencia: armarCambiarLoPedidoDeUnaDiferencia(dependencias),
    anularCompra: armarAnularCompra(dependencias),
    configurarCompras: armarConfigurarCompras(dependencias),
    declararPago: armarDeclararPago(dependencias),
    anularPago: armarAnularPago(dependencias),
    declararPagoACuenta: armarDeclararPagoACuenta(dependencias),
    registrarAnticipoAProveedor: armarRegistrarAnticipoAProveedor(dependencias),
    anularPagoACuenta: armarAnularPagoACuenta(dependencias),
    ajustarSaldoDeProveedor: armarAjustarSaldoDeProveedor(dependencias),
    anularAjusteDeSaldo: armarAnularAjusteDeSaldo(dependencias),
    registrarReintegroDeProveedor: armarRegistrarReintegroDeProveedor(dependencias),
    anularReintegro: armarAnularReintegro(dependencias),
    aplicarAnticipoAFactura: armarAplicarAnticipoAFactura(dependencias),
    deshacerAplicacionDeAnticipo: armarDeshacerAplicacionDeAnticipo(dependencias),
    anularRetencionDePago: armarAnularRetencionDePago(dependencias),
    completarDatosDeRetencion: armarCompletarDatosDeRetencion(dependencias),
    corregirCompra: armarCorregirCompra(dependencias),
    corregirLoRecibido: armarCorregirLoRecibido(dependencias),
    tomarElCosto: armarTomarElCosto(dependencias),
    corregirCostoRecibido: armarCorregirCostoRecibido(dependencias),
    confirmarDatosFiscales: armarConfirmarDatosFiscales(dependencias),
    exportarCompras: armarExportarCompras(dependencias),
    crearRubroDeGasto: armarCrearRubroDeGasto(dependencias),
    desactivarRubroDeGasto: armarDesactivarRubroDeGasto(dependencias),
    registrarGasto: armarRegistrarGasto(dependencias),
    anularGasto: armarAnularGasto(dependencias),
    marcarSalidaConGasto: armarMarcarSalidaConGasto(dependencias),
    anularMarcaDeSalida: armarAnularMarcaDeSalida(dependencias),
    ajustarImputacionDeGasto: armarAjustarImputacionDeGasto(dependencias),
    pedirSubidaDeAdjunto: armarPedirSubidaDeAdjunto(dependencias),
    confirmarSubidaDeAdjunto: armarConfirmarSubidaDeAdjunto(dependencias),
    anularAdjunto: armarAnularAdjunto(dependencias),
    descargarAdjuntoRecibido: armarDescargarAdjuntoRecibido(dependencias),
    configurarDestinatarioDePedidos: armarConfigurarDestinatarioDePedidos(dependencias),
    enviarPedidoDePago: armarEnviarPedidoDePago(dependencias),
    cargarCuentaBancaria: armarCargarCuentaBancaria(dependencias),
    confirmarCuentaBancaria: armarConfirmarCuentaBancaria(dependencias),
    marcarCuentaConProblema: armarMarcarCuentaConProblema(dependencias),
    reenviarPedidoDePago: armarReenviarPedidoDePago(dependencias),
    enviarDatosDeTransferencia: armarEnviarDatosDeTransferencia(dependencias),
    reintentarAvisoDeCambio: armarReintentarAvisoDeCambio(dependencias),
    anularPedidoDePago: armarAnularPedidoDePago(dependencias),
    actualizarPedidoDePago: armarActualizarPedidoDePago(dependencias),
    marcarPedidoPorOtroMedio: armarMarcarPedidoPorOtroMedio(dependencias),
    leerPedidoParaDescargar: armarLeerPedidoParaDescargar(dependencias),
    cerrarPedidoDePago: armarCerrarPedidoDePago(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES, unknown>;
}

export type CasosDeUsoDeCompras = ReturnType<typeof crearCasosDeUsoDeCompras>;

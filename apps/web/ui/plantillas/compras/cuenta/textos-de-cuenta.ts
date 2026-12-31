import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import {
  CLAVE_DE_TEXTO_DEL_MEDIO,
  MEDIOS_PARA_ELEGIR,
  type MedioDePago,
} from "../pago/modelo-de-pago";

/**
 * Los textos propios de la cuenta del proveedor ya resueltos (Compras CP-2c-1; aprobados por el dueño el 04/12/2026, DEC-COM-057). Lo ya aprobado en otras pantallas (declarar, fecha, medio, caja, motivo, importe, quitar, anular,
 * cancelar, guardar, porcentaje, sin sucursal, IVA) sale de `textosDeCompras()`, `textosDeGastos()` y el catálogo: una regla, un lugar. Lo que no tiene texto aprobado NO se escribe acá.
 */
export type TextosDeCuenta = Readonly<{
  pagarACuenta: string;
  esElDelPedido: string;
  si: string;
  no: string;
  registrarAnticipo: string;
  elegirFacturas: string;
  facturaConDiferencias: string;
  laMasAntiguaPrimero: string;
  importeTransferido: string;
  seCancelaDeLaDeuda: string;
  retenciones: string;
  agregarRetencion: string;
  tipoDeRetencion: string;
  referencia: string;
  saldoAFavor: string;
  ganancias: string;
  ingresosBrutos: string;
  suss: string;
  otra: string;
  numeroDeCertificado: string;
  fechaDelCertificado: string;
  regimen: string;
  base: string;
  alicuota: string;
  faltanDatosDelCertificado: string;
  avisoRetencionDeclarada: string;
  pendiente: string;
  pagos: string;
  aplicarAnticipo: string;
  deshacerAplicacion: string;
  anticiposSinFactura: string;
  retencionesIncompletas: string;
  incompletas: string;
  falta: string;
  completarDatos: string;
  /** Lo ya aprobado en otras pantallas (declarar pago, gastos, emitir): una regla, un lugar. */
  declararPago: string;
  fecha: string;
  medio: string;
  caja: string;
  motivo: string;
  importe: string;
  sinElegir: string;
  devolverElegirCaja: string;
  devolverSinCajas: string;
  devolverOtraCaja: string;
  cajaDondeEntra: string;
  anular: string;
  anulado: string;
  cancelar: string;
  cerrar: string;
  guardar: string;
  agregarMedio: string;
  quitar: string;
  sucursal: string;
  porcentaje: string;
  sinSucursal: string;
  sumaDePorcentajes: string;
  iva: string;
  descripcion: string;
  vence: string;
  aplicada: string;
  factura: string;
  proveedor: string;
  desde: string;
  hasta: string;
  aplicarFiltros: string;
  paginaSiguiente: string;
  sinResultados: string;
  /** Lo ya aprobado de conexión y de error (`conexion.*`, `estado.reintentar`): el pago con la red cortada o la respuesta perdida. */
  verificando: string;
  noSePuedeEnviar: string;
  reintentar: string;
  medios: Readonly<Record<MedioDePago, string>>;
}>;

export function textosDeCuenta(): TextosDeCuenta {
  return {
    verificando: texto({}, "conexion.verificando"),
    noSePuedeEnviar: texto({}, "conexion.no_se_puede_enviar"),
    reintentar: texto({}, "estado.reintentar"),
    pagarACuenta: texto({}, "compras.cuenta.pagar_a_cuenta"),
    esElDelPedido: texto({}, "compras.pagos.es_el_del_pedido"),
    si: texto({}, "compras.pagos.si"),
    no: texto({}, "compras.pagos.no"),
    registrarAnticipo: texto({}, "compras.cuenta.registrar_anticipo"),
    elegirFacturas: texto({}, "compras.cuenta.elegir_facturas"),
    facturaConDiferencias: texto({}, "compras.diferencia.sin_resolver_al_pagar"),
    laMasAntiguaPrimero: texto({}, "compras.cuenta.la_mas_antigua_primero"),
    importeTransferido: texto({}, "compras.cuenta.importe_transferido"),
    seCancelaDeLaDeuda: texto({}, "compras.cuenta.se_cancela_de_la_deuda"),
    retenciones: texto({}, "compras.cuenta.retenciones"),
    agregarRetencion: texto({}, "compras.cuenta.agregar_retencion"),
    tipoDeRetencion: texto({}, "compras.cuenta.tipo_de_retencion"),
    referencia: texto({}, "compras.cuenta.referencia"),
    saldoAFavor: texto({}, "compras.cuenta.saldo_a_favor"),
    ganancias: texto({}, "compras.cuenta.retencion.ganancias"),
    ingresosBrutos: texto({}, "compras.cuenta.retencion.ingresos_brutos"),
    suss: texto({}, "compras.cuenta.retencion.suss"),
    otra: texto({}, "compras.cuenta.retencion.otra"),
    numeroDeCertificado: texto({}, "compras.cuenta.numero_de_certificado"),
    fechaDelCertificado: texto({}, "compras.cuenta.fecha_del_certificado"),
    regimen: texto({}, "compras.cuenta.regimen"),
    base: texto({}, "compras.cuenta.base"),
    alicuota: texto({}, "compras.cuenta.alicuota"),
    faltanDatosDelCertificado: texto({}, "compras.cuenta.faltan_datos_del_certificado"),
    avisoRetencionDeclarada: texto({}, "compras.cuenta.aviso_retencion_declarada"),
    pendiente: texto({}, "compras.cuenta.pendiente"),
    pagos: texto({}, "compras.cuenta.pagos"),
    aplicarAnticipo: texto({}, "compras.cuenta.aplicar_anticipo"),
    deshacerAplicacion: texto({}, "compras.cuenta.deshacer_aplicacion"),
    anticiposSinFactura: texto({}, "compras.cuenta.anticipos_sin_factura"),
    retencionesIncompletas: texto({}, "compras.cuenta.retenciones_incompletas"),
    incompletas: texto({}, "compras.cuenta.incompletas"),
    falta: texto({}, "compras.cuenta.falta"),
    completarDatos: texto({}, "compras.cuenta.completar_datos"),
    declararPago: texto({}, "compras.pago.declarar"),
    fecha: texto({}, "fiscal.pantalla.rotulo_fecha"),
    medio: texto({}, "ventas.cobro.medio"),
    caja: texto({}, "caja.pantalla.titulo"),
    motivo: texto({}, "ventas.ticket.motivo"),
    importe: texto({}, "ventas.cobro.importe"),
    sinElegir: texto({}, "catalogo.dato.sin_elegir"),
    devolverElegirCaja: texto({}, "compras.pagos.devolver_elegir_caja"),
    devolverSinCajas: texto({}, "compras.pagos.devolver_sin_cajas"),
    devolverOtraCaja: texto({}, "compras.pagos.devolver_otra_caja"),
    cajaDondeEntra: texto({}, "compras.pagos.caja_donde_entra"),
    anular: texto({}, "ventas.ticket.anular"),
    anulado: texto({}, "caja.estado.anulado"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
    guardar: texto({}, "catalogo.accion.guardar"),
    agregarMedio: texto({}, "caja.medios.agregar"),
    quitar: texto({}, "catalogo.accion.quitar"),
    sucursal: texto({}, "caja.campo.sucursal"),
    porcentaje: texto({}, "compras.gasto.porcentaje"),
    sinSucursal: texto({}, "compras.gasto.sin_sucursal"),
    sumaDePorcentajes: texto({}, "compras.gasto.suma_de_porcentajes"),
    iva: texto({}, "compras.factura.iva"),
    descripcion: texto({}, "fiscal.pantalla.emitir_descripcion"),
    vence: texto({}, "compras.control.vence"),
    aplicada: texto({}, "compras.factura.aplicada"),
    factura: texto({}, "fiscal.pantalla.tipo_factura"),
    proveedor: texto({}, "compras.compra.proveedor"),
    desde: texto({}, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto({}, "fiscal.pantalla.listado_rotulo_hasta"),
    aplicarFiltros: texto({}, "fiscal.pantalla.listado_aplicar"),
    paginaSiguiente: texto({}, "fiscal.pantalla.listado_pagina_siguiente"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    medios: Object.fromEntries(
      MEDIOS_PARA_ELEGIR.map((m) => [m, texto({}, CLAVE_DE_TEXTO_DEL_MEDIO[m])]),
    ) as Record<MedioDePago, string>,
  };
}

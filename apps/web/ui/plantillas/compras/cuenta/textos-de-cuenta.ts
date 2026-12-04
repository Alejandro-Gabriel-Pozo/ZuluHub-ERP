import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos propios de la cuenta del proveedor ya resueltos (Compras CP-2c-1; aprobados por el dueño el 04/12/2026, DEC-COM-057). Lo ya aprobado en otras pantallas (declarar, fecha, medio, caja, motivo, importe, quitar, anular,
 * cancelar, guardar, porcentaje, sin sucursal, IVA) sale de `textosDeCompras()`, `textosDeGastos()` y el catálogo: una regla, un lugar. Lo que no tiene texto aprobado NO se escribe acá.
 */
export type TextosDeCuenta = Readonly<{
  pagarACuenta: string;
  registrarAnticipo: string;
  elegirFacturas: string;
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
}>;

export function textosDeCuenta(): TextosDeCuenta {
  return {
    pagarACuenta: texto({}, "compras.cuenta.pagar_a_cuenta"),
    registrarAnticipo: texto({}, "compras.cuenta.registrar_anticipo"),
    elegirFacturas: texto({}, "compras.cuenta.elegir_facturas"),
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
  };
}

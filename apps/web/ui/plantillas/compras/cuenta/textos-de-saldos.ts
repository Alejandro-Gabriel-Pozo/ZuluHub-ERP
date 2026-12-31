import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { textosDeCuenta, type TextosDeCuenta } from "./textos-de-cuenta";

/**
 * Los textos de las pantallas de saldos de proveedores ya resueltos (Compras CP-5b; los nueve de CP-5 los aprobó el dueño el 04/12/2026, DEC-COM-081). Suma a los de la cuenta del proveedor (`textosDeCuenta()`: pagos, saldo a favor,
 * pendiente, fecha, motivo, importe, anular, anulado, sucursal, porcentaje…) lo propio de CP-5 y lo ya aprobado que solo estas pantallas usan («Registrado» de Cierre, «Anulación» de Caja, «Agregar», «Nota de crédito», «Nota de débito»).
 * Lo que no tiene texto aprobado NO se escribe acá.
 */
export type TextosDeSaldos = TextosDeCuenta &
  Readonly<{
    proveedoresConSaldo: string;
    saldo: string;
    debemos: string;
    estadoDeCuenta: string;
    facturasAPagar: string;
    vencida: string;
    ajustarSaldo: string;
    registrarAjuste: string;
    recuperarSaldoAFavor: string;
    registrarReintegro: string;
    /** «Los datos cambiaron mientras los mirabas…» (ya aprobado): otra persona usó o anuló el saldo elegido. */
    datosCambiaron: string;
    reintegroDelProveedor: string;
    debemosMas: string;
    debemosMenos: string;
    registrado: string;
    anulacion: string;
    agregar: string;
    notaDeCredito: string;
    notaDeDebito: string;
  }>;

export function textosDeSaldos(): TextosDeSaldos {
  return {
    ...textosDeCuenta(),
    proveedoresConSaldo: texto({}, "compras.cuenta.proveedores_con_saldo"),
    saldo: texto({}, "compras.cuenta.saldo"),
    debemos: texto({}, "compras.cuenta.debemos"),
    estadoDeCuenta: texto({}, "compras.cuenta.estado_de_cuenta"),
    facturasAPagar: texto({}, "compras.cuenta.facturas_a_pagar"),
    vencida: texto({}, "compras.cuenta.vencida"),
    ajustarSaldo: texto({}, "compras.cuenta.ajustar_saldo"),
    registrarAjuste: texto({}, "compras.cuenta.registrar_ajuste"),
    recuperarSaldoAFavor: texto({}, "compras.cuenta.recuperar_saldo_a_favor"),
    datosCambiaron: texto({}, "cierre.error.datos_cambiaron"),
    registrarReintegro: texto({}, "compras.cuenta.registrar_reintegro"),
    reintegroDelProveedor: texto({}, "compras.cuenta.reintegro_del_proveedor"),
    debemosMas: texto({}, "compras.cuenta.debemos_mas"),
    debemosMenos: texto({}, "compras.cuenta.debemos_menos"),
    registrado: texto({}, "cierre.conciliacion.registrado"),
    anulacion: texto({}, "caja.movimiento.anulacion"),
    agregar: texto({}, "compras.ficha.agregar"),
    notaDeCredito: texto({}, "fiscal.pantalla.tipo_nota_de_credito"),
    notaDeDebito: texto({}, "fiscal.pantalla.tipo_nota_de_debito"),
  };
}

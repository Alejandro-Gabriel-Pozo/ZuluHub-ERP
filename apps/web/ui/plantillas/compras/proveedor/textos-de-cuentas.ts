import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de la sección «CBU» de la ficha del proveedor y del aviso al cargar una factura, ya resueltos. Los que llevan un dato dejan su marca para reemplazar. */
export type TextosDeCuentas = Readonly<{
  titulo: string;
  titular: string;
  banco: string;
  cbu: string;
  alias: string;
  cargar: string;
  cuitDelTitular: string;
  sinNumero: string;
  confirmar: string;
  conQuien: string;
  confirmadoCon: string;
  contactoReciente: string;
  cuitDistinto: string;
  ultimoPago: string;
  sinConfirmar: string;
  cargadoYConfirmado: string;
  conProblema: string;
  marcarProblema: string;
  quienAviso: string;
  queDijo: string;
  conProblemaBloquea: string;
  elegir: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
}>;

export function textosDeCuentas(): TextosDeCuentas {
  return {
    titulo: texto({}, "compras.cuentas.titulo"),
    titular: texto({}, "compras.cuentas.titular"),
    banco: texto({}, "compras.cuentas.banco"),
    cbu: texto({}, "compras.cuentas.titulo"),
    alias: texto({}, "compras.cuentas.alias"),
    cargar: texto({}, "compras.cuentas.cargar"),
    cuitDelTitular: texto({}, "compras.cuentas.cuit_del_titular"),
    sinNumero: texto({}, "compras.cuentas.sin_numero"),
    confirmar: texto({}, "compras.cuentas.confirmar"),
    conQuien: texto({}, "compras.cuentas.con_quien"),
    confirmadoCon: texto({}, "compras.cuentas.confirmado_con"),
    contactoReciente: texto({}, "compras.cuentas.contacto_reciente"),
    cuitDistinto: texto({}, "compras.cuentas.cuit_distinto"),
    ultimoPago: texto({}, "compras.cuentas.ultimo_pago"),
    sinConfirmar: texto({}, "compras.cuentas.sin_confirmar"),
    cargadoYConfirmado: texto({}, "compras.cuentas.cargado_y_confirmado"),
    conProblema: texto({}, "compras.cuentas.con_problema"),
    marcarProblema: texto({}, "compras.cuentas.marcar_problema"),
    quienAviso: texto({}, "compras.cuentas.quien_aviso"),
    queDijo: texto({}, "compras.cuentas.que_dijo"),
    conProblemaBloquea: texto({}, "compras.cuentas.con_problema_bloquea"),
    elegir: texto({}, "compras.cuentas.con_quien"),
    guardar: texto({}, "catalogo.accion.guardar"),
    cancelar: texto({}, "catalogo.accion.cancelar"),
    cerrar: texto({}, "vidriera.producto.cerrar"),
  };
}

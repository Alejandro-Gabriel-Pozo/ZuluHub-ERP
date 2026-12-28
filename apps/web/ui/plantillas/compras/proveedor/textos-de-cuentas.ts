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
  contactoBloqueado: string;
  contactoBloqueadoSinAnterior: string;
  sinContacto: string;
  comoSeHablo: string;
  comos: Readonly<Record<"TELEFONO" | "WHATSAPP" | "EN_PERSONA" | "OTRO", string>>;
  nombreDeQuienAtendio: string;
  fechaEnQueSeHablo: string;
  origenDelContacto: string;
  origenes: Readonly<Record<"FACTURA" | "WEB" | "EN_PERSONA" | "OTRO", string>>;
  detalle: string;
  problemaAnterior: string;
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
    confirmar: texto({}, "compras.cuentas.chequear"),
    conQuien: texto({}, "compras.cuentas.con_quien"),
    confirmadoCon: texto({}, "compras.cuentas.chequeado_con"),
    contactoBloqueado: texto({}, "compras.cuentas.contacto_bloqueado"),
    contactoBloqueadoSinAnterior: texto({}, "compras.cuentas.contacto_bloqueado_sin_anterior"),
    sinContacto: texto({}, "compras.cuentas.sin_contacto"),
    comoSeHablo: texto({}, "compras.cuentas.como_se_hablo"),
    comos: {
      TELEFONO: texto({}, "compras.cuentas.como_telefono"),
      WHATSAPP: texto({}, "compras.cuentas.como_whatsapp"),
      EN_PERSONA: texto({}, "compras.cuentas.como_en_persona"),
      OTRO: texto({}, "compras.cuentas.como_otro"),
    },
    nombreDeQuienAtendio: texto({}, "compras.cuentas.nombre_de_quien_atendio"),
    fechaEnQueSeHablo: texto({}, "compras.cuentas.fecha_en_que_se_hablo"),
    origenDelContacto: texto({}, "compras.cuentas.origen_del_contacto"),
    origenes: {
      FACTURA: texto({}, "compras.cuentas.origen_factura"),
      WEB: texto({}, "compras.cuentas.origen_web"),
      EN_PERSONA: texto({}, "compras.cuentas.origen_en_persona"),
      OTRO: texto({}, "compras.cuentas.como_otro"),
    },
    detalle: texto({}, "compras.cuentas.detalle_del_origen"),
    problemaAnterior: texto({}, "compras.cuentas.problema_anterior"),
    cuitDistinto: texto({}, "compras.cuentas.cuit_distinto"),
    ultimoPago: texto({}, "compras.cuentas.ultimo_pago"),
    sinConfirmar: texto({}, "compras.cuentas.sin_chequear"),
    cargadoYConfirmado: texto({}, "compras.cuentas.cargado_y_chequeado"),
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

import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Para revisar» ya resueltos. */
export function textosDeParaRevisar() {
  return {
    sucursal: texto({}, "sucursal.etiqueta"),
    elegirSucursal: texto({}, "sucursal.elegir"),
    aplicar: texto({}, "fiscal.pantalla.listado_aplicar"),
    sinSucursal: texto({}, "ventas.anulaciones.sin_sucursal"),
    titulo: texto({}, "para_revisar.titulo"),
    vacio: texto({}, "para_revisar.vacio"),
    fechaYHora: texto({}, "ventas.anulaciones.fecha_y_hora"),
    persona: texto({}, "clientes.lista.persona"),
    tipo: texto({}, "caja.campo.tipo"),
    detalle: texto({}, "stock.accion.detalle"),
    ticket: texto({}, "ventas.anulaciones.ticket"),
    verMas: texto({}, "presupuestos.lista.siguientes"),
    marcar: texto({}, "para_revisar.marcar"),
    desmarcar: texto({}, "para_revisar.desmarcar"),
    revisadoPor: texto({}, "para_revisar.revisado_por"),
    laRevisaOtraPersona: texto({}, "para_revisar.la_revisa_otra_persona"),
    sinRevisar: (cantidad: string) => texto({}, "para_revisar.sin_revisar", { cantidad }),
    sinRevisarPropias: (cantidad: string) =>
      texto({}, "para_revisar.sin_revisar_propias", { cantidad }),
    /** Por qué no se cargó una factura a cuenta, por el código del último intento. */
    motivosDeLaCarga: {
      CLIENTE_SIN_CUENTA_HABILITADA: texto({}, "para_revisar.motivo.sin_cuenta"),
      CUENTA_SUSPENDIDA: texto({}, "para_revisar.motivo.suspendida"),
      SIN_PERMISO: texto({}, "para_revisar.motivo.sin_permiso"),
      ACTOR_SIN_ACCESO: texto({}, "para_revisar.motivo.sin_acceso"),
      SUCURSAL_FUERA_DE_ALCANCE: texto({}, "para_revisar.motivo.sin_sucursal"),
      DATOS_INVALIDOS: texto({}, "para_revisar.motivo.datos_invalidos"),
    },
    tipos: {
      STOCK_NEGATIVO: texto({}, "para_revisar.tipo.stock_negativo"),
      LOTE_VENCIDO: texto({}, "para_revisar.tipo.lote_vencido"),
      EFECTIVO_NEGATIVO: texto({}, "para_revisar.tipo.efectivo_negativo"),
      SIN_IDENTIFICAR: texto({}, "para_revisar.tipo.sin_identificar"),
      LIMITE_SUPERADO: texto({}, "para_revisar.tipo.limite_superado"),
      A_CUENTA_CORRIENTE: texto({}, "ventas.anulaciones.a_cuenta_corriente"),
      CUENTA_MOSTRADA: texto({}, "ventas.anulaciones.cuenta_mostrada"),
      MEDIO_CORREGIDO: texto({}, "para_revisar.tipo.medio_corregido"),
      FACTURA_SIN_CARGAR: texto({}, "para_revisar.tipo.factura_sin_cargar"),
    },
  } as const;
}

export type TextosDeParaRevisar = ReturnType<typeof textosDeParaRevisar>;

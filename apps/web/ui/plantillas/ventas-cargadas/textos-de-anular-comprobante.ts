import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * Los textos de la pantalla «Anular» (CVC-3d-2a) ya resueltos, como DATOS PLANOS (viajan a un componente de cliente). «Anular», «Anular · {comprobante}» y «Motivo» son los de la maqueta v14 (DEC-CVC-012, f18);
 * «Primero se anula la nota.» lo aceptó el orquestador por delegación (DEC-CVC-049); el rechazo por notas vigentes («No se puede anular: tiene notas vigentes.», f50) sale del catálogo de errores.
 */
export type TextosDeAnularComprobante = Readonly<{
  anular: string;
  motivo: string;
  conNotasVigentes: string;
  primeroLaNota: string;
  notasSobreLaFactura: string;
}>;

export function textosDeAnularComprobante(): TextosDeAnularComprobante {
  return {
    anular: texto({}, "ventas_cargadas.accion.anular"),
    motivo: texto({}, "ventas_cargadas.anular.motivo"),
    conNotasVigentes: texto({}, "ventas_cargadas.error.factura_con_notas"),
    primeroLaNota: texto({}, "ventas_cargadas.anular.primero_la_nota"),
    notasSobreLaFactura: texto({}, "ventas_cargadas.detalle.notas_sobre_la_factura"),
  };
}

/** El título de la pantalla: «Anular · Factura A 00003-00000430». */
export const tituloDeAnular = (comprobante: string): string =>
  texto({}, "ventas_cargadas.anular.titulo", { comprobante });

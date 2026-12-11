import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { TextosDeLaCorreccion } from "./modelo-de-carga-de-comprobante";

/**
 * Los textos de la pantalla «Corregir» (CVC-3d-2b) ya resueltos, como DATOS PLANOS (viajan a un componente de cliente). «Corregir», «Corregir · {comprobante}» y la ayuda del motivo son los de la maqueta v14 (DEC-CVC-012, f18 y f19);
 * «Motivo» es el mismo de anular; el resto del formulario es el de la carga. «Este comprobante ya está anulado.» sale del catálogo de errores (DEC-CVC-049).
 */
export type TextosDeCorregirComprobante = Readonly<{
  corregir: string;
  correccion: TextosDeLaCorreccion;
  yaAnulado: string;
}>;

export function textosDeCorregirComprobante(): TextosDeCorregirComprobante {
  return {
    corregir: texto({}, "ventas_cargadas.accion.corregir"),
    correccion: {
      motivo: texto({}, "ventas_cargadas.anular.motivo"),
      ayuda: texto({}, "ventas_cargadas.corregir.ayuda"),
    },
    yaAnulado: texto({}, "ventas_cargadas.error.ya_anulado"),
  };
}

/** El título de la pantalla: «Corregir · Factura A 00003-00000430». */
export const tituloDeCorregir = (comprobante: string): string =>
  texto({}, "ventas_cargadas.corregir.titulo", { comprobante });

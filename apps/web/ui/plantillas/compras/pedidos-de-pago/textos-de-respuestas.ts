import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Respuestas a los pedidos de pago». */
export type TextosDeRespuestas = Readonly<{
  pedido: string;
  sinAsignar: string;
  dudosa: string;
  desconocida: string;
  sinResultados: string;
}>;

export function textosDeRespuestas(): TextosDeRespuestas {
  return {
    pedido: texto({}, "compras.orden.pedido"),
    sinAsignar: texto({}, "stock.lotes.sin_asignar"),
    dudosa: texto({}, "compras.pedidos_de_pago.respuesta_dudosa"),
    desconocida: texto({}, "compras.pedidos_de_pago.respuesta_desconocida"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
  };
}

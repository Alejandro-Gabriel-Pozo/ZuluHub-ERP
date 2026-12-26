import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";

/** Los textos de «Respuestas a los pedidos de pago». */
export type TextosDeRespuestas = Readonly<{
  pedido: string;
  sinAsignar: string;
  dudosa: string;
  desconocida: string;
  sinResultados: string;
  descargar: string;
  noDisponible: string;
  noSeGuardo: string;
  imagenesDelCorreo: string;
  motivos: Readonly<Record<"FORMATO" | "TAMANO" | "MACROS" | "DANADO" | "CUPO", string>>;
}>;

export function textosDeRespuestas(): TextosDeRespuestas {
  return {
    pedido: texto({}, "compras.orden.pedido"),
    sinAsignar: texto({}, "stock.lotes.sin_asignar"),
    dudosa: texto({}, "compras.pedidos_de_pago.respuesta_dudosa"),
    desconocida: texto({}, "compras.pedidos_de_pago.respuesta_desconocida"),
    sinResultados: texto({}, "catalogo.lista.sin_resultados"),
    descargar: texto({}, "compras.adjuntos.descargar"),
    noDisponible: texto({}, "error.adjuntos_no_disponibles"),
    noSeGuardo: texto({}, "compras.pedidos_de_pago.adjunto_no_guardado"),
    imagenesDelCorreo: texto({}, "compras.pedidos_de_pago.imagenes_del_correo"),
    motivos: {
      FORMATO: texto({}, "compras.pedidos_de_pago.adjunto_formato"),
      TAMANO: texto({}, "compras.pedidos_de_pago.adjunto_tamano"),
      MACROS: texto({}, "compras.pedidos_de_pago.adjunto_macros"),
      DANADO: texto({}, "compras.pedidos_de_pago.adjunto_danado"),
      CUPO: texto({}, "compras.pedidos_de_pago.adjunto_cupo"),
    },
  };
}

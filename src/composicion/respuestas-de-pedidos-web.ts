import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { etiquetaDelPedido } from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Respuestas a los pedidos de pago» (tramo 4): la lectura para la pantalla. Pide `pedidos_de_pago.ver` (gerente y administrador) con alcance sobre TODAS las sucursales; para los demás, el genérico. Es una LECTURA: no escribe.
 * Sale campo por campo (lista de permitidos): nunca el token del pedido ni ids internos de más. Lo que escribió un tercero (remitente, asunto, cuerpo) viaja como texto. Chequeo: `test/integracion/compras-respuestas-web.test.ts`.
 */
export type DependenciasDeRespuestasDePedidosWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarRespuestasDePedidos">;
  respuesta: DependenciasDeRespuesta;
}>;

export type RespuestaParaLaPantalla = Readonly<{
  id: string;
  /** `PP-000123`; `null` si el pedido no tiene número. */
  pedido: string | null;
  sinAsignar: boolean;
  autenticidad: "CONFIABLE" | "DUDOSA" | "DESCONOCIDA";
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  recibidaEn: string;
}>;

export function listarLasRespuestasDePedidos(
  d: DependenciasDeRespuestasDePedidosWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly RespuestaParaLaPantalla[]>> {
  return accionDeCompras(
    d.respuesta,
    {},
    () => ok(null),
    () => d.consultas().listarRespuestasDePedidos(contexto),
    (respuestas) =>
      respuestas.map((r) => ({
        id: r.respuestaId,
        pedido: r.numeroDelPedido === null ? null : etiquetaDelPedido(r.numeroDelPedido),
        sinAsignar: r.estado === "SIN_ASIGNAR",
        autenticidad: r.autenticidad,
        remitente: r.remitente,
        asunto: r.asunto,
        cuerpo: r.cuerpo,
        recibidaEn: r.recibidaEn,
      })),
  );
}

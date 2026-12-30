import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { etiquetaDelPedido } from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import { entradaDeDescargarAdjuntoRecibido } from "./entradas-de-adjuntos";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Respuestas a los pedidos de pago» (tramo 4): la lectura para la pantalla. Pide `pedidos_de_pago.ver` (gerente y administrador) con alcance sobre TODAS las sucursales; para los demás, el genérico. Es una LECTURA: no escribe.
 * Sale campo por campo (lista de permitidos): nunca el token del pedido ni ids internos de más. Lo que escribió un tercero (remitente, asunto, cuerpo) viaja como texto. Chequeo: `test/integracion/compras-respuestas-web.test.ts`.
 */
export type DependenciasDeRespuestasDePedidosWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarRespuestasDePedidos">;
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "descargarAdjuntoRecibido">;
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
  /** Los archivos que traía; vacío para quien no puede pagar. */
  adjuntos: readonly Readonly<{
    adjuntoId: string;
    nombre: string;
    incrustado: boolean;
    motivo: "FORMATO" | "TAMANO" | "MACROS" | "DANADO" | "CUPO" | null;
  }>[];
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
        adjuntos: r.adjuntos.map((a) => ({
          adjuntoId: a.adjuntoId,
          nombre: a.nombre,
          incrustado: a.incrustado,
          motivo: a.motivo,
        })),
      })),
  );
}

/** La URL para bajar un archivo recibido; `null` ante cualquier rechazo (sin permiso, de otra empresa o de otra respuesta, sin almacén): no se distingue. */
export async function urlDelAdjuntoRecibido(
  d: DependenciasDeRespuestasDePedidosWeb,
  contexto: ContextoOperativo,
  respuestaId: unknown,
  adjuntoId: unknown,
): Promise<string | null> {
  const r = await accionDeCompras(
    d.respuesta,
    { respuestaId, adjuntoId },
    entradaDeDescargarAdjuntoRecibido,
    (entrada) => d.casosDeUso().descargarAdjuntoRecibido(contexto, entrada),
    (x) => x.url,
  );
  return r.ok ? r.dato : null;
}

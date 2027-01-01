import { generarPdfDelPedido } from "../adaptadores/pdf/pdf-del-pedido";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { etiquetaDelPedido } from "../modulos/compras/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";
import { z } from "zod";

/** El PDF de un pedido de pago para mandarlo por otro medio (DEC-COM-276). El permiso y qué pedido se puede bajar los decide el caso de uso. */
export type DependenciasDelPedidoDescargable = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "leerPedidoParaDescargar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type PdfDelPedido = Readonly<{ nombre: string; bytes: Uint8Array<ArrayBuffer> }>;

export async function obtenerElPdfDelPedido(
  d: DependenciasDelPedidoDescargable,
  contexto: ContextoOperativo,
  pedidoId: string,
): Promise<Respuesta<PdfDelPedido>> {
  const leido = await accionDeCompras(
    d.respuesta,
    { pedidoId },
    (crudo) => leer(z.strictObject({ pedidoId: identificador }), crudo),
    (entrada) => d.casosDeUso().leerPedidoParaDescargar(contexto, entrada),
    (salida) => salida,
  );
  if (!leido.ok) return leido;
  const nombre = etiquetaDelPedido(leido.dato.numero);
  const bytes = await generarPdfDelPedido({
    titulo: nombre,
    texto: leido.dato.texto,
    creadoEn: contexto.ahora,
  });
  return { ok: true, dato: { nombre: `${nombre}.pdf`, bytes } };
}

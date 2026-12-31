import "server-only";
import { obtenerElPdfDelPedido } from "../../../src/composicion/pedido-descargable-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { dependenciasDeSesion } from "./sesion";

/** El PDF de un pedido de pago para su ruta de descarga. El permiso lo decide el caso de uso. */
export const pdfDelPedido = (contexto: ContextoOperativo, pedidoId: string) =>
  obtenerElPdfDelPedido(
    { casosDeUso: web.casosDeUsoDeCompras, respuesta: dependenciasDeSesion.respuesta },
    contexto,
    pedidoId,
  );

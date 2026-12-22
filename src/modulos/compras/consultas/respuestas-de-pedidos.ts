import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import type { AutenticidadDeRespuesta } from "../dominio/autenticidad-de-respuesta";
import { esUuid } from "../persistencia/filas";
import type { EstadoDeRespuesta } from "../persistencia/repositorio-de-respuestas";
import { type Lector } from "./comun";

/**
 * Lo que se ve de una respuesta por correo a un pedido de pago (0206): lo que escribió un TERCERO (Administración u otra persona). Se muestra siempre como TEXTO, nunca como HTML. Nunca sale el token del pedido ni el id del correo en el proveedor.
 */
export type RespuestaDeLista = Readonly<{
  respuestaId: string;
  pedidoId: string;
  numeroDelPedido: number | null;
  /** `ASIGNADA`: la mandó el destinatario del pedido; `SIN_ASIGNAR`: otra dirección (dudosa). */
  estado: EstadoDeRespuesta;
  remitente: string;
  /** Si pasó la verificación del correo (DEC-COM-206): solo una etiqueta; sin dato es `DESCONOCIDA`, nunca confiable. */
  autenticidad: AutenticidadDeRespuesta;
  asunto: string | null;
  cuerpo: string | null;
  recibidaEn: string;
}>;

const ACCION = ["pedidos_de_pago.ver"] as const;
/**
 * SUPUESTO (DEC-COM-204): las respuestas se muestran los últimos 30 días contados por la fecha en que se recibieron; pasado ese plazo «se archivan» (siguen guardadas: nada se borra, solo dejan de listarse). El plazo no salió de una decisión del dueño: se
 * cambia acá, en un solo lugar.
 */
export const DIAS_DE_RESPUESTAS_A_LA_VISTA = 30;
/** Cuántas respuestas trae la lista como máximo. */
export const MAXIMO_DE_RESPUESTAS_EN_LA_LISTA = 100;
const MILISEGUNDOS_POR_DIA = 86_400_000;

/**
 * Las respuestas por correo de los pedidos de pago de la empresa, de la más nueva a la más vieja, de los últimos `DIAS_DE_RESPUESTAS_A_LA_VISTA` días (hasta 100), con el filtro opcional de un pedido. Pide `pedidos_de_pago.ver` (gerente y administrador) y
 * alcance sobre TODAS las sucursales (falla cerrado: un rol propio con alcance parcial no las ve, como el resto de los pedidos). Las SIN_ASIGNAR salen para esos mismos roles. Nada sale de otra empresa.
 */
export function armarConsultasDeRespuestasDePedidos(leer: Lector) {
  return {
    listarRespuestasDePedidos(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ pedidoId?: string | undefined }> = {},
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<readonly RespuestaDeLista[], ErrorDeCompras>> => {
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          if (entrada.pedidoId !== undefined && !esUuid(entrada.pedidoId)) {
            return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          }
          const desde = new Date(
            contexto.ahora.getTime() - DIAS_DE_RESPUESTAS_A_LA_VISTA * MILISEGUNDOS_POR_DIA,
          );
          const recibidas = await tx.respuestasDePedido.recibidasDesde(
            contexto.empresaId,
            desde,
            MAXIMO_DE_RESPUESTAS_EN_LA_LISTA,
          );
          const filtradas =
            entrada.pedidoId === undefined
              ? recibidas
              : recibidas.filter((r) => r.pedidoId === entrada.pedidoId);
          const numeros = new Map<string, number | null>();
          for (const id of new Set(filtradas.map((r) => r.pedidoId))) {
            numeros.set(id, (await tx.pedidosDePago.porId(contexto.empresaId, id))?.numero ?? null);
          }
          return ok(
            filtradas.map((r) => ({
              respuestaId: r.id,
              pedidoId: r.pedidoId,
              numeroDelPedido: numeros.get(r.pedidoId) ?? null,
              estado: r.estado,
              remitente: r.remitente,
              autenticidad: r.autenticidad,
              asunto: r.asunto,
              cuerpo: r.cuerpo,
              recibidaEn: r.recibidaEn.toISOString(),
            })),
          );
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}

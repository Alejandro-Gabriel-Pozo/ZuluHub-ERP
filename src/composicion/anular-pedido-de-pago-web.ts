import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer, texto } from "./entradas-de-facturacion-lectura";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * «Anular» un pedido de pago desde la web: solo arma el pedido del caso de uso `anularPedidoDePago`, que trae el permiso (`pedidos_de_pago.anular`, gerente y administrador), el alcance, el bloqueo del pedido (el mismo del envío), la
 * repetición segura (`yaExistia`) y la auditoría. Del navegador salen solo el pedido y el motivo. Chequeo: `test/integracion/compras-anular-pedido-web.test.ts`.
 */
export type DependenciasDeAnularPedidoWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCompras"]>, "anularPedidoDePago">;
  respuesta: DependenciasDeRespuesta;
}>;

const forma = z.strictObject({ pedidoId: identificador, motivo: texto });

export function anularElPedidoDePago(
  d: DependenciasDeAnularPedidoWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ anulado: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    (entrada) => leer(forma, entrada),
    (entrada) => d.casosDeUso().anularPedidoDePago(contexto, entrada),
    (salida) => ({ anulado: salida.anulado }),
  );
}

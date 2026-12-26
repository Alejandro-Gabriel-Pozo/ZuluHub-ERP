import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { DependenciasDeLaIngesta } from "./ingerir-respuesta-de-pedido";

/**
 * EL MAIL DE UN PEDIDO QUE REBOTÓ (0281): la dirección de Administración lo rechazó. Solo lo llama la recepción, después de verificar la firma del aviso y de ubicar el envío por el identificador del
 * proveedor de correo; corre con el contexto de sistema de esa empresa. Un aviso por cada destinatario: el rebote de la COPIA (quien pidió) no cuenta. Repetirlo no escribe ni audita de nuevo.
 */
export type EntradaDeRebote = Readonly<{
  pedidoId: string;
  numeroDeEnvio: number;
  destinatarioRebotado: string;
}>;
export type ResultadoDelRebote = "ANOTADO" | "YA_ESTABA" | "NO_CORRESPONDE";

export function crearIngestaDeRebote(dependencias: DependenciasDeLaIngesta) {
  return async function ingerirRebote(
    contexto: ContextoOperativo,
    entrada: EntradaDeRebote,
  ): Promise<Resultado<ResultadoDelRebote, "BASE_NO_DISPONIBLE">> {
    const { empresaId } = contexto;
    const r = await dependencias.transacciones.ejecutar({ contexto }, async (tx) => {
      await tx.pedidosDePago.bloquearElPedido(empresaId, entrada.pedidoId);
      const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
      if (pedido === null || pedido.anulaA !== null)
        return ok<ResultadoDelRebote>("NO_CORRESPONDE");
      const destinatario =
        entrada.numeroDeEnvio === 1
          ? pedido.destinatario
          : (await tx.pedidosDePago.reenviosDe(empresaId, pedido.id)).find(
              (x) => x.numeroDeEnvio === entrada.numeroDeEnvio,
            )?.destinatario;
      if (destinatario !== entrada.destinatarioRebotado.trim().toLowerCase()) {
        return ok<ResultadoDelRebote>("NO_CORRESPONDE");
      }
      const nuevo = await tx.pedidosDePago.anotarRebote(
        empresaId,
        pedido.id,
        entrada.numeroDeEnvio,
      );
      if (!nuevo) return ok<ResultadoDelRebote>("YA_ESTABA");
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: null,
        accion: "PEDIDO_DE_PAGO_REBOTADO",
        entidad: "pedido_de_pago",
        entidadId: pedido.id,
        despues: { numeroDeEnvio: entrada.numeroDeEnvio },
      });
      return ok<ResultadoDelRebote>("ANOTADO");
    });
    return r.ok ? ok(r.valor) : err("BASE_NO_DISPONIBLE");
  };
}

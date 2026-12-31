import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";

export type EntradaDeMarcarPorOtroMedio = Readonly<{ pedidoId: string }>;
export type SalidaDeMarcarPorOtroMedio = Readonly<{ marcado: true; yaExistia: boolean }>;

/**
 * «Enviado por otro medio» (DEC-COM-276): quien pide pagos deja asentado que mandó por su cuenta un pedido que el sistema no manda. Solo un pedido ORIGINAL sin anular que se armó sin correo o cuyo correo falló en
 * forma definitiva (uno en cola todavía puede salir: marcarlo lo mandaría dos veces). Marcar dos veces (también a la vez) deja UNA marca y UNA auditoría.
 */
export function armarMarcarPedidoPorOtroMedio(dependencias: DependenciasDeCompras) {
  return async function marcarPedidoPorOtroMedio(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarPorOtroMedio,
  ): Promise<Resultado<SalidaDeMarcarPorOtroMedio, ErrorDeCompras>> {
    const { empresaId, personaId } = contexto;
    if (personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeMarcarPorOtroMedio, ErrorDeCompras>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.marcarPedidoPorOtroMedio),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          if (pedido === null || pedido.anulaA !== null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          await tx.pedidosDePago.bloquearElPedido(empresaId, pedido.id);
          if ((await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null) {
            return err("PEDIDO_DE_PAGO_YA_ANULADO");
          }
          if ((await tx.pedidosDePago.otroMedioDe(empresaId, pedido.id)) !== null) {
            return ok({ marcado: true, yaExistia: true });
          }
          if (pedido.destinatario !== null) {
            // Cuenta el último envío PEDIDO, no el último registrado: un reenvío en cola todavía no tiene fila y saldría igual.
            const numero =
              (await tx.pedidosDePago.reenviosDe(empresaId, pedido.id)).at(-1)?.numeroDeEnvio ?? 1;
            const deEse = (await tx.pedidosDePago.enviosDe(empresaId, pedido.id)).filter(
              (e) => e.numeroDeEnvio === numero,
            );
            if (
              !deEse.some((e) => e.resultado === "FALLO_DEFINITIVO") ||
              deEse.some((e) => e.resultado === "ENVIADO")
            ) {
              return err("PEDIDO_DE_PAGO_INVALIDO");
            }
          }
          const nueva = await tx.pedidosDePago.anotarOtroMedio(empresaId, pedido.id, personaId);
          if (nueva) {
            await tx.auditoria.registrar({
              empresaId,
              actorPersonaId: personaId,
              accion: "PEDIDO_DE_PAGO_ENVIADO_POR_OTRO_MEDIO",
              entidad: "pedido_de_pago",
              entidadId: pedido.id,
              despues: { numero: pedido.numero, total: pedido.total },
            });
          }
          return ok({ marcado: true, yaExistia: !nueva });
        },
      ),
    );
  };
}

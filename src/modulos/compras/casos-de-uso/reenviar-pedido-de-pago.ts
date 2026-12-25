import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import {
  claveDelReenvioDelPedido,
  TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
  type TxConTrabajos,
} from "./enviar-pedido-de-pago";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeReenviarPedido = Readonly<{
  pedidoId: string;
  /** El número de envío que rebotó (el que la persona está mirando). */
  numeroRebotado: number;
}>;
export type SalidaDeReenviarPedido = Readonly<{ numeroDeEnvio: number; yaExistia: boolean }>;

/**
 * REENVIAR un pedido cuyo mail rebotó (0281; SUPUESTO (DEC-COM-251): solo en ese caso): el mismo pedido y el mismo contenido (la misma versión de la cuenta), a la dirección de Administración configurada HOY, que es lo que
 * se corrige cuando rebota. Deja el número siguiente y un trabajo en la cola. Doble clic o dos personas a la vez: un solo mail (la fila del reenvío es única por número y la base exige el rebote del anterior).
 */
export function armarReenviarPedidoDePago(dependencias: DependenciasDeCompras) {
  return async function reenviarPedidoDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeReenviarPedido,
  ): Promise<R<SalidaDeReenviarPedido>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    const rebotado = entrada.numeroRebotado;
    if (!Number.isInteger(rebotado) || rebotado < 1) return err("PEDIDO_DE_PAGO_NO_REBOTADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (transaccion): Promise<R<SalidaDeReenviarPedido>> => {
          const tx: TxConTrabajos = transaccion;
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.reenviarPedidoDePago),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          if (tx.trabajos === undefined) return err("PEDIDO_DE_PAGO_INVALIDO");
          await tx.pedidosDePago.bloquearElPedido(empresaId, entrada.pedidoId);
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          if (pedido === null || pedido.anulaA !== null) {
            return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          }
          if ((await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null) {
            return err("PEDIDO_DE_PAGO_YA_ANULADO");
          }
          const siguiente = rebotado + 1;
          const reenvios = await tx.pedidosDePago.reenviosDe(empresaId, pedido.id);
          if (reenvios.some((r) => r.numeroDeEnvio === siguiente)) {
            return ok({ numeroDeEnvio: siguiente, yaExistia: true });
          }
          const rebotes = await tx.pedidosDePago.rebotesDe(empresaId, pedido.id);
          if (!rebotes.includes(rebotado)) return err("PEDIDO_DE_PAGO_NO_REBOTADO");
          const destinatario = await tx.pedidosDePago.destinatarioVigente(empresaId);
          if (destinatario === null) return err("DESTINATARIO_NO_CONFIGURADO");
          const cuentaId = await tx.pedidosDePago.cuentaDelEnvio(empresaId, pedido.id, rebotado);
          if (cuentaId !== null) {
            const cuenta = await tx.cuentasBancarias.porId(empresaId, cuentaId);
            if (cuenta !== null && cuenta.problema !== null) {
              return err("PEDIDO_DE_PAGO_CBU_CON_PROBLEMA");
            }
          }
          await tx.pedidosDePago.anotarReenvio(empresaId, pedido.id, {
            numeroDeEnvio: siguiente,
            destinatario: destinatario.direccion,
            por: persona,
          });
          await tx.trabajos.encolar({
            empresaId,
            tipo: TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
            datos: { pedidoId: pedido.id, numeroDeEnvio: siguiente },
            claveDeIdempotencia: claveDelReenvioDelPedido(pedido.id, siguiente),
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "PEDIDO_DE_PAGO_REENVIADO",
            entidad: "pedido_de_pago",
            entidadId: pedido.id,
            despues: { numeroDeEnvio: siguiente },
          });
          return ok({ numeroDeEnvio: siguiente, yaExistia: false });
        },
      ),
    );
  };
}

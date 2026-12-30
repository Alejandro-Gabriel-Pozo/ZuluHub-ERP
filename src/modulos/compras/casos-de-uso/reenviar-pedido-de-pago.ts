import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuid } from "../dominio/identificadores";
import { puedeSalirEnElMail } from "../dominio/cuenta-bancaria";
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
 * REENVIAR un pedido cuyo mail rebotó (0281; SUPUESTO (DEC-COM-251): solo en ese caso): el mismo pedido (con los datos de transferencia solo si la cuenta vigente está confirmada), a la dirección de Administración configurada HOY, que es lo que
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
          // Marcado «enviado por otro medio» (0336): no vuelve a salir por correo. Se mira bajo el mismo bloqueo que la marca.
          if ((await tx.pedidosDePago.otroMedioDe(empresaId, pedido.id)) !== null) {
            return err("PEDIDO_DE_PAGO_INVALIDO");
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
          await tx.pedidosDePago.anotarReenvio(empresaId, pedido.id, {
            numeroDeEnvio: siguiente,
            motivo: "REBOTE",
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

export type EntradaDeEnviarDatosDeTransferencia = Readonly<{ pedidoId: string }>;

/**
 * ENVIAR LOS DATOS DE TRANSFERENCIA (dueño, 25/12/2026) de un pedido que salió con «CBU pendiente», ya confirmada la cuenta: el MISMO pedido y el mismo asunto, como envío siguiente, a la misma dirección. Lo
 * aprieta una persona con el permiso de la cuenta. Que las facturas sigan sin anular y sin pagar lo mira el trabajo antes de mandar. Doble clic o dos personas: un solo mail.
 */
export function armarEnviarDatosDeTransferencia(dependencias: DependenciasDeCompras) {
  return async function enviarDatosDeTransferencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeEnviarDatosDeTransferencia,
  ): Promise<R<SalidaDeReenviarPedido>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (transaccion): Promise<R<SalidaDeReenviarPedido>> => {
          const tx: TxConTrabajos = transaccion;
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.enviarDatosDeTransferencia),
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
          // Marcado «enviado por otro medio» (0336): no vuelve a salir por correo. Se mira bajo el mismo bloqueo que la marca.
          if ((await tx.pedidosDePago.otroMedioDe(empresaId, pedido.id)) !== null) {
            return err("PEDIDO_DE_PAGO_INVALIDO");
          }
          const reenvios = await tx.pedidosDePago.reenviosDe(empresaId, pedido.id);
          const envios = await tx.pedidosDePago.enviosDe(empresaId, pedido.id);
          const ultimo = reenvios.at(-1);
          // El de los datos ya está pedido y todavía no terminó (o ya salió): no se pide otro.
          if (
            ultimo?.motivo === "DATOS_DE_TRANSFERENCIA" &&
            !envios.some(
              (e) => e.numeroDeEnvio === ultimo.numeroDeEnvio && e.resultado === "FALLO_DEFINITIVO",
            )
          ) {
            return ok({ numeroDeEnvio: ultimo.numeroDeEnvio, yaExistia: true });
          }
          const salio = envios.findLast((e) => e.resultado === "ENVIADO");
          if (salio === undefined || (await tx.pedidosDePago.llevoCuenta(empresaId, pedido.id))) {
            return err("PEDIDO_DE_PAGO_SIN_DATOS_PENDIENTES");
          }
          const vigente = await tx.cuentasBancarias.vigente(empresaId, pedido.proveedorId);
          if (vigente === null || !puedeSalirEnElMail(vigente)) {
            return err("PEDIDO_DE_PAGO_SIN_DATOS_PENDIENTES");
          }
          const destinatario =
            reenvios.find((r) => r.numeroDeEnvio === salio.numeroDeEnvio)?.destinatario ??
            pedido.destinatario;
          // Solo hay datos que completar en lo que salió por correo, así que hay a quién.
          if (destinatario === null) return err("PEDIDO_DE_PAGO_SIN_DATOS_PENDIENTES");
          const siguiente = (ultimo?.numeroDeEnvio ?? 1) + 1;
          await tx.pedidosDePago.anotarReenvio(empresaId, pedido.id, {
            numeroDeEnvio: siguiente,
            motivo: "DATOS_DE_TRANSFERENCIA",
            destinatario,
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
            accion: "DATOS_DE_TRANSFERENCIA_PEDIDOS",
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

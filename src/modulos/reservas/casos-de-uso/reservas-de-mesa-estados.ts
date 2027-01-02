import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { EstadoDeReservaDeMesa } from "../persistencia/repositorio-de-reservas-de-mesa";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import { liberarFranjasEnTx } from "./franjas-en-tx";
import {
  ocupar,
  reservaBloqueada,
  salidaConAvisos,
  type R,
  type SalidaDeReservaDeMesa,
} from "./reservas-de-mesa-comun";
import { traducirErrores } from "./traducir";

export type EntradaDeCambiarEstadoDeReservaDeMesa = Readonly<{
  reservaId: string;
  /** La versión que la persona estaba viendo: un reintento viejo no pisa lo que otro hizo después. */
  version: number;
  motivo?: string | undefined;
}>;

type PasoDeEstado = Readonly<{
  accion: "salon.cancelar_reserva_de_mesa";
  desde: readonly EstadoDeReservaDeMesa[];
  hasta: EstadoDeReservaDeMesa;
  constancia: string;
}>;

/**
 * Cambiar el estado, con su historial, su ocupación y su constancia en una transacción. Repetición (`YA_ESTABA`): si ya está en el estado pedido no escribe. La fila se toma `FOR UPDATE`.
 */
function armarPasoDeEstado(dependencias: DependenciasDeReservas, paso: PasoDeEstado) {
  return async function cambiarEstado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeReservaDeMesa,
  ): Promise<R<SalidaDeReservaDeMesa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.reservaId)) return err("IDENTIFICADOR_INVALIDO");
    let motivo: string | null = null;
    if (entrada.motivo !== undefined && entrada.motivo.trim() !== "") {
      const leido = motivoDeCancelacionDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("MOTIVO_INVALIDO");
      motivo = leido.valor;
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeReservaDeMesa>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, paso.accion);
          if (!previo.ok) return previo;
          const actual = await reservaBloqueada(tx, contexto, entrada.reservaId);
          if (!actual.ok) return actual;
          const antes = actual.valor;
          if (antes.estado === paso.hasta) {
            return ok(await salidaConAvisos(tx, contexto, antes, true));
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          if (!paso.desde.includes(antes.estado)) return err("RESERVA_DE_MESA_NO_EDITABLE");
          // «No vino» recién desde la hora de la reserva, como en Turnos.
          if (paso.hasta === "NO_VINO" && contexto.ahora.getTime() < antes.inicio.getTime()) {
            return err("RESERVA_DE_MESA_TODAVIA_NO_EMPEZO");
          }
          const despues = await tx.reservasDeMesa.cambiar(empresaId, antes.id, {
            estado: paso.hasta,
          });
          await tx.reservasDeMesa.anotarEstado(empresaId, despues, {
            por: previo.valor.persona,
            en: contexto.ahora,
            motivo,
          });
          if (paso.hasta === "CONFIRMADA") {
            await ocupar(tx, contexto, despues);
          } else {
            await liberarFranjasEnTx(
              tx,
              empresaId,
              {
                tipo: "MESA",
                reservaDeMesaId: antes.id,
                motivo: paso.hasta === "NO_VINO" ? "MESA_NO_VINO" : "MESA_CANCELADA",
              },
              contexto.ahora,
            );
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: paso.constancia,
            entidad: "reserva_de_mesa",
            entidadId: antes.id,
            antes: { estado: antes.estado },
            despues: { estado: despues.estado },
          });
          return ok(await salidaConAvisos(tx, contexto, despues, false));
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}

export const armarCancelarReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.cancelar_reserva_de_mesa",
    desde: ["CONFIRMADA"],
    hasta: "CANCELADA",
    constancia: "RESERVA_DE_MESA_CANCELADA",
  });

/** SUPUESTO (DEC-RES-230): «no vino» solo deja el estado; no cobra nada. */
export const armarMarcarNoVinoReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.cancelar_reserva_de_mesa",
    desde: ["CONFIRMADA"],
    hasta: "NO_VINO",
    constancia: "RESERVA_DE_MESA_SIN_PRESENTARSE",
  });

/** Deshacer una cancelación o un «no vino» (mismo permiso que cancelar, DEC-RES-231: quien se equivoca puede volver atrás): vuelve a ocupar la mesa; si ya la tomaron, `RECURSO_OCUPADO` y no cambia nada. */
export const armarDeshacerReservaDeMesa = (dependencias: DependenciasDeReservas) =>
  armarPasoDeEstado(dependencias, {
    accion: "salon.cancelar_reserva_de_mesa",
    desde: ["CANCELADA", "NO_VINO"],
    hasta: "CONFIRMADA",
    constancia: "RESERVA_DE_MESA_RECUPERADA",
  });

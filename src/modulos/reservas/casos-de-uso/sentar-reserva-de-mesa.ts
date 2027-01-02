import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { cuentaPorId, MOTIVO_DEL_SISTEMA } from "../../ventas/publico";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { TxDeReservas } from "./contrato";
import { DECLARACIONES_DE_SENTAR } from "./declaraciones-de-sentar";
import type { ErrorDeReservas } from "./errores";
import {
  ocupar,
  reservaBloqueada,
  salidaConAvisos,
  type SalidaDeReservaDeMesa,
} from "./reservas-de-mesa-comun";
import { traducirErrores } from "./traducir";

/** Lo que Reservas necesita del salón, sobre SU transacción (lo arma la composición con las piezas del salón). */
export type SalonParaReservas<Tx, E> = Readonly<{
  /** Abre la cuenta de la mesa; si ya tenía una abierta devuelve esa (`yaExistia`) sin escribir. */
  abrirEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    pedido: Readonly<{ cuentaId: string; mesaId: string; comensales: number }>,
  ): Promise<Resultado<Readonly<{ cuentaId: string; yaExistia: boolean }>, E>>;
  /** Libera la mesa (anula su cuenta sin pedidos). */
  liberarEnTx(
    tx: Tx,
    contexto: ContextoOperativo,
    persona: PersonaId,
    cuentaId: string,
  ): Promise<Resultado<unknown, E>>;
  /** Vuelve a correr si otra persona abrió la cuenta de esa mesa en el mismo instante. */
  repetirSiOtroAbrio<S>(correr: () => Promise<S>): Promise<S>;
}>;

export type DependenciasDeSentar<Tx extends TxDeReservas, E> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  salon: SalonParaReservas<Tx, E>;
}>;

type R<S, E> = Resultado<S, ErrorDeReservas | ErrorDePersistencia | E>;

export type EntradaDeSentarReservaDeMesa = Readonly<{
  reservaId: string;
  /** La versión que la persona estaba viendo. */
  version: number;
  /** Lo manda la pantalla: es el id de la cuenta que se abre. */
  cuentaId: string;
  comensales: number;
  /** La mesa ya tiene una cuenta abierta y quien sienta confirmó que es la de esta reserva. */
  usarLaCuentaAbierta?: boolean | undefined;
}>;
export type SalidaDeSentarReservaDeMesa = SalidaDeReservaDeMesa & Readonly<{ cuentaId: string }>;

/**
 * Sentar una reserva (guard `salon.reservar_mesa` y `cuentas.abrir`): la cuenta de la mesa se abre y la reserva pasa a SENTADA en la MISMA transacción, o no pasa nada.
 * Si la mesa ya tiene cuenta abierta AVISA (`MESA_CON_CUENTA_ABIERTA`) y deja seguir confirmando. Repetición (`YA_ESTABA`): una reserva ya sentada devuelve su cuenta sin escribir.
 * La fila se toma `FOR UPDATE`: dos personas a la vez abren una sola cuenta.
 */
export function armarSentarReservaDeMesa<Tx extends TxDeReservas, E>(
  d: DependenciasDeSentar<Tx, E>,
) {
  return async function sentarReservaDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeSentarReservaDeMesa,
  ): Promise<R<SalidaDeSentarReservaDeMesa, E>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.reservaId) || !ES_UUID.test(entrada.cuentaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const correr = async (): Promise<R<SalidaDeSentarReservaDeMesa, E>> =>
      d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeSentarReservaDeMesa, E>> => {
          const [accion, ...demas] = accionesDeCaso(DECLARACIONES_DE_SENTAR.sentarReservaDeMesa);
          const previo = await prepararCaso(tx, contexto, d.reglas, accion);
          if (!previo.ok) return previo;
          for (const otra of demas) {
            const tambien = await prepararCaso(tx, contexto, d.reglas, otra);
            if (!tambien.ok) return tambien;
          }
          const actual = await reservaBloqueada(tx, contexto, entrada.reservaId);
          if (!actual.ok) return actual;
          const antes = actual.valor;
          if (antes.estado === "SENTADA" && antes.cuentaId !== null) {
            return ok({
              ...(await salidaConAvisos(tx, contexto, antes, true)),
              cuentaId: antes.cuentaId,
            });
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          if (antes.estado !== "CONFIRMADA") return err("RESERVA_DE_MESA_NO_EDITABLE");
          const abierta = await d.salon.abrirEnTx(tx, contexto, previo.valor.persona, {
            cuentaId: entrada.cuentaId,
            mesaId: antes.mesaId,
            comensales: entrada.comensales,
          });
          if (!abierta.ok) return abierta;
          const { cuentaId, yaExistia } = abierta.valor;
          // La de este mismo intento no es «otra cuenta».
          const ajena = yaExistia && cuentaId !== entrada.cuentaId.toLowerCase();
          if (ajena && entrada.usarLaCuentaAbierta !== true) return err("MESA_CON_CUENTA_ABIERTA");
          const despues = await tx.reservasDeMesa.cambiar(empresaId, antes.id, {
            estado: "SENTADA",
            cuentaId,
          });
          await tx.reservasDeMesa.anotarEstado(empresaId, despues, {
            por: previo.valor.persona,
            en: contexto.ahora,
            motivo: null,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVA_DE_MESA_SENTADA",
            entidad: "reserva_de_mesa",
            entidadId: antes.id,
            antes: { estado: antes.estado },
            despues: { estado: despues.estado, cuentaId },
          });
          return ok({ ...(await salidaConAvisos(tx, contexto, despues, false)), cuentaId });
        },
      );
    return traducirErrores(await d.salon.repetirSiOtroAbrio(correr), ["CUENTA_YA_TIENE_RESERVA"]);
  };
}

export type EntradaDeDeshacerSentar = Readonly<{ reservaId: string; version: number }>;

/**
 * Deshacer «sentar» (guard `salon.cancelar_reserva_de_mesa` y `cuentas.anular`): solo si la cuenta no tiene pedidos; libera la mesa y la reserva vuelve a CONFIRMADA en la misma transacción.
 * Una cuenta ya cobrada o trasladada no se deshace. Repetición (`YA_ESTABA`): si ya está confirmada no escribe.
 */
export function armarDeshacerSentarReservaDeMesa<Tx extends TxDeReservas, E>(
  d: DependenciasDeSentar<Tx, E>,
) {
  return async function deshacerSentarReservaDeMesa(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeshacerSentar,
  ): Promise<R<SalidaDeReservaDeMesa, E>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.reservaId)) return err("IDENTIFICADOR_INVALIDO");
    return traducirErrores(
      await d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeReservaDeMesa, E>> => {
          const [accion, ...demas] = accionesDeCaso(
            DECLARACIONES_DE_SENTAR.deshacerSentarReservaDeMesa,
          );
          const previo = await prepararCaso(tx, contexto, d.reglas, accion);
          if (!previo.ok) return previo;
          for (const otra of demas) {
            const tambien = await prepararCaso(tx, contexto, d.reglas, otra);
            if (!tambien.ok) return tambien;
          }
          const actual = await reservaBloqueada(tx, contexto, entrada.reservaId);
          if (!actual.ok) return actual;
          const antes = actual.valor;
          if (antes.estado === "CONFIRMADA") {
            return ok(await salidaConAvisos(tx, contexto, antes, true));
          }
          if (antes.version !== entrada.version) return err("VERSION_DESACTUALIZADA");
          if (antes.estado !== "SENTADA" || antes.cuentaId === null) {
            return err("RESERVA_DE_MESA_NO_EDITABLE");
          }
          const cuenta = await cuentaPorId(tx, empresaId, antes.cuentaId);
          const yaLiberada =
            cuenta?.estado === "ANULADA" && cuenta.motivo === MOTIVO_DEL_SISTEMA.MESA_LIBERADA;
          if (!yaLiberada) {
            // Cobrada o mudada a otra mesa no se deshace.
            if (cuenta?.estado !== "ABIERTA" || cuenta.ancla?.id !== antes.mesaId) {
              return err("RESERVA_DE_MESA_NO_EDITABLE");
            }
            const libre = await d.salon.liberarEnTx(
              tx,
              contexto,
              previo.valor.persona,
              antes.cuentaId,
            );
            if (!libre.ok) return libre;
          }
          const despues = await tx.reservasDeMesa.cambiar(empresaId, antes.id, {
            estado: "CONFIRMADA",
            cuentaId: null,
          });
          await tx.reservasDeMesa.anotarEstado(empresaId, despues, {
            por: previo.valor.persona,
            en: contexto.ahora,
            motivo: null,
          });
          if (!(await tx.reservasDeMesa.estaOcupando(empresaId, antes.id))) {
            await ocupar(tx, contexto, despues);
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "RESERVA_DE_MESA_SENTADA_DESHECHA",
            entidad: "reserva_de_mesa",
            entidadId: antes.id,
            antes: { estado: antes.estado, cuentaId: antes.cuentaId },
            despues: { estado: despues.estado },
          });
          return ok(await salidaConAvisos(tx, contexto, despues, false));
        },
      ),
      ["RECURSO_OCUPADO"],
    );
  };
}

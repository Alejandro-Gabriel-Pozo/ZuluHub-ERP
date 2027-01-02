import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { Turno } from "../persistencia/repositorio-de-turnos";
import { ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import {
  cancelarTurnoEnTx,
  conReparto,
  darTurnoEnTx,
  leerPedidoDeTurno,
  profesionalDeSuAlcance,
  turnoYaDado,
  type EntradaDeCrearTurno,
} from "./turno-en-tx";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeMoverTurno = EntradaDeCrearTurno & Readonly<{ turnoId: string }>;
export type SalidaDeMoverTurno = Readonly<{ turno: Turno; yaEstaba: boolean }>;

/**
 * Mover o corregir un turno (guards `turnos.cancelar` y `turnos.crear`, y las reglas de agenda de los dos): cancela el anterior y da el nuevo en UNA transacción. Si el nuevo no entra, el anterior
 * queda como estaba. El anterior se libera primero, así que correrlo dentro de su propio horario no choca consigo mismo.
 * Concurrencia: el anterior se toma `FOR UPDATE`. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el `id` del nuevo): devuelve el ya dado sin escribir.
 */
export function armarMoverTurno(dependencias: DependenciasDeReservas) {
  return async function moverTurno(
    contexto: ContextoOperativo,
    entrada: EntradaDeMoverTurno,
  ): Promise<R<SalidaDeMoverTurno>> {
    const { turnoId, ...nuevo } = entrada;
    if (!ES_UUID.test(turnoId) || turnoId.toLowerCase() === nuevo.id.toLowerCase()) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const pedido = leerPedidoDeTurno(nuevo);
    if (!pedido.ok) return pedido;
    return conReparto<SalidaDeMoverTurno>(
      dependencias,
      contexto,
      pedido.valor.elegido,
      async (tx) => {
        const puedeCancelar = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "turnos.cancelar",
        );
        if (!puedeCancelar.ok) return puedeCancelar;
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, "turnos.crear");
        if (!previo.ok) return previo;
        const anterior = await tx.turnos.bloquear(contexto.empresaId, turnoId);
        if (anterior === null) return err("TURNO_NO_ENCONTRADO");
        const recurso = await profesionalDeSuAlcance(
          tx,
          contexto,
          dependencias,
          anterior.recursoId,
        );
        if (!recurso.ok) return recurso;
        const dado = await turnoYaDado(tx, contexto, dependencias, pedido.valor);
        if (anterior.estado !== "RESERVADO") {
          if (dado !== null) {
            return dado.ok ? ok({ turno: dado.valor.turno, yaEstaba: true }) : dado;
          }
          return err(anterior.estado === "AUSENTE" ? "TURNO_MARCADO_AUSENTE" : "TURNO_CANCELADO");
        }
        // El id del nuevo ya es de otro turno y el anterior sigue en pie: no es la repetición de este pedido.
        if (dado !== null) return dado.ok ? err("CLAVE_REUTILIZADA") : dado;
        await cancelarTurnoEnTx(tx, contexto, previo.valor.persona, anterior, {
          motivo: null,
          movidoA: pedido.valor.id,
        });
        const creado = await darTurnoEnTx(
          tx,
          contexto,
          dependencias,
          previo.valor.persona,
          pedido.valor,
          anterior.id,
        );
        // Un error acá deshace también la cancelación: la transacción entera se aborta.
        return creado.ok ? ok({ turno: creado.valor.turno, yaEstaba: false }) : creado;
      },
    );
  };
}

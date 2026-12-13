import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada } from "./estadias";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeVincularEstadiaConCliente = Readonly<{ estadiaId: string; parteId: string }>;
export type SalidaDeVincularEstadiaConCliente = Readonly<{ estadiaId: string; yaEstaba: boolean }>;

/**
 * Vincular una estadía con un cliente (`parte`; guard `estadias.editar`; la sucursal de la estadía en el alcance), en cualquier estado de la estadía. El vínculo se fija UNA vez y no se cambia
 * ni se quita (la base lo impone): vincular con otra parte distinta es `ESTADIA_CON_OTRO_CLIENTE` y no cambia nada. Una parte que no existe o es de otra empresa es `PARTE_NO_ENCONTRADA`, sin
 * distinguir cuál de las dos (la rechaza la base: `estadia_parte_fkey`). Repetición (`YA_ESTABA`): el mismo vínculo devuelve `yaEstaba` sin escribir ni auditar. Concurrencia: la estadía se
 * toma `FOR UPDATE`; dos vínculos a la vez con partes distintas se serializan y el segundo recibe el error. La constancia lleva solo identificadores, nunca datos personales.
 */
export function armarVincularEstadiaConCliente(dependencias: DependenciasDeReservas) {
  return async function vincularEstadiaConCliente(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularEstadiaConCliente,
  ): Promise<R<SalidaDeVincularEstadiaConCliente>> {
    if (!ES_UUID.test(entrada.estadiaId) || !ES_UUID.test(entrada.parteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const parteId = entrada.parteId.toLowerCase();
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeVincularEstadiaConCliente>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.editar");
          if (!previo.ok) return previo;
          const actual = await estadiaBloqueada(tx, contexto, entrada.estadiaId);
          if (!actual.ok) return actual;
          const e = actual.valor;
          const hecho = await tx.estadias.vincularConCliente(contexto.empresaId, e.id, parteId);
          if (hecho === "NO_EXISTE") return err("ESTADIA_NO_ENCONTRADA");
          if (hecho === "OTRA_PARTE") return err("ESTADIA_CON_OTRO_CLIENTE");
          if (hecho === "YA_ESTABA") return ok({ estadiaId: e.id, yaEstaba: true });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ESTADIA_VINCULADA_CON_CLIENTE",
            entidad: "estadia",
            entidadId: e.id,
            antes: { parteId: null },
            despues: { parteId, sucursalId: e.sucursalId },
          });
          return ok({ estadiaId: e.id, yaEstaba: false });
        },
      ),
      ["PARTE_NO_ENCONTRADA", "ESTADIA_CON_OTRO_CLIENTE"],
    );
  };
}

export type EntradaDeVincularReservaConCliente = Readonly<{ reservaId: string; parteId: string }>;
export type SalidaDeVincularReservaConCliente = Readonly<{
  reservaId: string;
  /** Cuántas estadías se vincularon ahora; 0 si todas ya estaban vinculadas con ese cliente. */
  vinculadas: number;
  yaEstaba: boolean;
}>;

/**
 * Vincular con un cliente TODAS las estadías de una reserva que aún no tienen uno (guard `estadias.editar`; la sucursal de la reserva en el alcance; DEC-RES-048), en UNA transacción y todo o nada: las que ya
 * tienen ESE cliente se saltean; si alguna tiene OTRO, `ESTADIA_CON_OTRO_CLIENTE` y no se vincula ninguna. Una parte que no existe, de otra empresa o anonimizada es `PARTE_NO_ENCONTRADA` (la rechaza la base).
 * Repetición (`YA_ESTABAN`): devuelve `yaEstaba` sin escribir ni auditar. Concurrencia: todas las estadías se toman `FOR UPDATE` por id; dos vínculos a la vez con clientes distintos se serializan y el segundo
 * recibe el error. Una constancia por estadía vinculada, con solo identificadores (nunca datos personales).
 */
export function armarVincularReservaConCliente(dependencias: DependenciasDeReservas) {
  return async function vincularReservaConCliente(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularReservaConCliente,
  ): Promise<R<SalidaDeVincularReservaConCliente>> {
    if (!ES_UUID.test(entrada.reservaId) || !ES_UUID.test(entrada.parteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const parteId = entrada.parteId.toLowerCase();
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeVincularReservaConCliente>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.editar");
          if (!previo.ok) return previo;
          const reserva = await tx.reservas.porId(contexto.empresaId, entrada.reservaId);
          if (reserva === null) return err("RESERVA_NO_ENCONTRADA");
          const alcance = await exigirLaSucursal(tx, contexto, reserva.sucursalId);
          if (!alcance.ok) return alcance;
          const hecho = await tx.estadias.vincularLasDeLaReserva(
            contexto.empresaId,
            reserva.id,
            parteId,
          );
          if (hecho.estado !== "VINCULADAS") {
            if (hecho.estado === "NO_EXISTE") return err("RESERVA_NO_ENCONTRADA");
            if (hecho.estado === "OTRA_PARTE") return err("ESTADIA_CON_OTRO_CLIENTE");
            return ok({ reservaId: reserva.id, vinculadas: 0, yaEstaba: true });
          }
          for (const e of hecho.vinculadas) {
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: "ESTADIA_VINCULADA_CON_CLIENTE",
              entidad: "estadia",
              entidadId: e.id,
              antes: { parteId: null },
              despues: { parteId, sucursalId: e.sucursalId },
            });
          }
          return ok({
            reservaId: reserva.id,
            vinculadas: hecho.vinculadas.length,
            yaEstaba: false,
          });
        },
      ),
      ["PARTE_NO_ENCONTRADA", "ESTADIA_CON_OTRO_CLIENTE"],
    );
  };
}

import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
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

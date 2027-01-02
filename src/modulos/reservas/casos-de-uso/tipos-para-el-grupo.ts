import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  nochesEntreFechas,
  ordenarTiposParaElGrupo,
  topesDeLaNoche,
  type ExcesoDeCapacidad,
  type TipoCandidato,
  type TipoOfrecido,
  type TopesDelTipo,
} from "../dominio/capacidad";
import { habitacionesPorNoche, nochesDeLaDisponibilidad } from "../dominio/disponibilidad";
import { nochesDeLaEstadia, personasDeLaEstadia } from "../dominio/estadias";
import { excesoDeLaEstadiaEnTx } from "./capacidad-en-tx";
import { ES_UUID } from "./comun";
import type { TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";

type R<S> = Resultado<S, ErrorDeReservas>;

export type EntradaDeTiposParaElGrupo = Readonly<{
  sucursalId: string;
  /** La primera noche (`aaaa-mm-dd`). */
  entrada: string;
  /** El día de salida: su noche no se cuenta. */
  salida: string;
  adultos: number;
  menores: number;
  /** La habitación elegida, si hay: para avisar si el grupo no entra en su tipo. */
  habitacionId?: string | undefined;
}>;

export type TiposParaElGrupo = Readonly<{
  /** Los tipos con una habitación libre todas las noches, ordenados; `null` si el rango es más largo que el de la disponibilidad. */
  tipos: readonly TipoOfrecido[] | null;
  /** `null`: la habitación elegida admite al grupo, o no se eligió ninguna. */
  exceso: (ExcesoDeCapacidad & Readonly<{ nombre: string }>) | null;
}>;

/** El pedido validado: ids con forma, noches y personas con las reglas de la estadía. */
export function leerElPedidoDeTiposParaElGrupo(
  entrada: EntradaDeTiposParaElGrupo,
): R<EntradaDeTiposParaElGrupo> {
  const { habitacionId, sucursalId } = entrada;
  if (typeof sucursalId !== "string" || !ES_UUID.test(sucursalId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (habitacionId !== undefined && !ES_UUID.test(habitacionId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const estadia = nochesDeLaEstadia(entrada.entrada, entrada.salida);
  if (!estadia.ok) return estadia;
  const grupo = personasDeLaEstadia(entrada.adultos, entrada.menores);
  if (!grupo.ok) return grupo;
  return ok({
    sucursalId,
    habitacionId,
    entrada: estadia.valor.entrada,
    salida: estadia.valor.salida,
    ...grupo.valor,
  });
}

/** Los tipos activos con alguna habitación libre TODAS las noches, con los topes que les rigen cada noche. */
async function candidatosDelRango(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  sucursal: string,
  desde: string,
  hasta: string,
  noches: readonly string[],
): Promise<readonly TipoCandidato[]> {
  const { empresaId } = contexto;
  const tipos = (await tx.disponibilidad.tipos(empresaId, sucursal)).filter((t) => t.activa);
  const habitaciones = await tx.disponibilidad.habitaciones(empresaId, sucursal, desde, hasta);
  const ocupaciones = await tx.disponibilidad.ocupaciones(
    empresaId,
    sucursal,
    desde,
    hasta,
    contexto.ahora,
  );
  const capacidades = await tx.tiposDeHabitacion.capacidadesDe(
    empresaId,
    tipos.map((t) => t.id),
  );
  const filas = habitacionesPorNoche(noches, habitaciones, ocupaciones);
  return tipos.map((tipo) => {
    const topes = noches.map((noche) => topesDeLaNoche(capacidades, tipo.id, noche));
    return {
      tipoId: tipo.id,
      nombre: tipo.nombre,
      habitacionesLibres: filas
        .filter((f) => f.porNoche.every((n) => n?.tipoId === tipo.id && n.estado === "LIBRE"))
        .map((f) => f.habitacionId),
      // Sin capacidad cargada alguna noche, no se puede ofrecer.
      topesPorNoche: topes.every((t): t is TopesDelTipo => t !== null) ? topes : [],
    };
  });
}

/** El pedido ya validado y la sucursal ya comprobada. */
export async function tiposParaElGrupoEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  pedido: EntradaDeTiposParaElGrupo,
): Promise<R<TiposParaElGrupo>> {
  const { sucursalId: sucursal, habitacionId, entrada, salida, adultos, menores } = pedido;
  const grupo = { adultos, menores };
  let exceso: TiposParaElGrupo["exceso"] = null;
  if (habitacionId !== undefined) {
    const habitacion = await tx.habitaciones.porId(contexto.empresaId, habitacionId);
    if (habitacion === null || habitacion.sucursalId !== sucursal) {
      return err("HABITACION_NO_ENCONTRADA");
    }
    const hallado = await excesoDeLaEstadiaEnTx(tx, contexto.empresaId, {
      habitacionId,
      entrada,
      salida,
      ...grupo,
    });
    if (hallado !== null) {
      const tipos = await tx.disponibilidad.tipos(contexto.empresaId, sucursal);
      const nombre = tipos.find((t) => t.id === hallado.tipoId)?.nombre ?? "";
      exceso = { ...hallado, nombre };
    }
  }
  const rango = nochesDeLaDisponibilidad(entrada, salida);
  if (!rango.ok) return ok({ tipos: null, exceso });
  const candidatos = await candidatosDelRango(
    tx,
    contexto,
    sucursal,
    rango.valor.desde,
    rango.valor.hasta,
    nochesEntreFechas(rango.valor.desde, rango.valor.hasta),
  );
  return ok({ tipos: ordenarTiposParaElGrupo(candidatos, grupo), exceso });
}

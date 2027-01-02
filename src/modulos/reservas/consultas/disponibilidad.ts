import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId as aSucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { excesoDeLaEstadiaEnTx } from "../casos-de-uso/capacidad-en-tx";
import { ES_UUID } from "../casos-de-uso/comun";
import type { DependenciasDeReservas, TxDeReservas } from "../casos-de-uso/contrato";
import type { ErrorDeReservas } from "../casos-de-uso/errores";
import {
  nochesEntreFechas,
  ordenarTiposParaElGrupo,
  topesDeLaNoche,
  type ExcesoDeCapacidad,
  type TipoCandidato,
  type TipoOfrecido,
  type TopesDelTipo,
} from "../dominio/capacidad";
import { nochesDeLaEstadia, personasDeLaEstadia } from "../dominio/estadias";
import {
  cuposPorTipo,
  habitacionesPorNoche,
  nochesDeLaDisponibilidad,
  type CupoDeLaNoche,
  type EstadoDeLaNoche,
} from "../dominio/disponibilidad";
import { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS as D } from "./declaraciones";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/**
 * Una sola foto: las tres lecturas (tipos, habitaciones y ocupaciones) corren en UNA transacción de solo lectura `serializable`, que ve el mismo instante de la base. Con `read committed`
 * cada lectura vería el suyo y una habitación podría figurar libre y bloqueada a la vez, o un bloqueo cargado entre dos lecturas aparecer a medias.
 */
const LECTURA = { aislamiento: "serializable", soloLectura: true } as const;

export type EntradaDeLaDisponibilidad = Readonly<{
  /** La sucursal de trabajo: obligatoria (nunca «todas»), con forma de id y en el alcance de quien mira. */
  sucursalId: string;
  /** La primera noche (`aaaa-mm-dd`). */
  desde: string;
  /** El día de salida (`aaaa-mm-dd`): su noche NO se cuenta. Hasta 62 noches desde `desde`. */
  hasta: string;
  /** Un tipo de la sucursal: además de su cupo, la lista de sus habitaciones noche por noche. Sin él, el cupo de todos los tipos y nada más. */
  tipoId?: string | undefined;
}>;

export type TipoConCupo = Readonly<{
  tipo: Readonly<{ id: string; nombre: string; activo: boolean }>;
  /** Una entrada por noche, en el orden de `noches`. */
  porNoche: readonly CupoDeLaNoche[];
}>;

export type HabitacionDelTipo = Readonly<{
  id: string;
  nombre: string;
  /** Una entrada por noche, en el orden de `noches`; `null` si esa noche no es de este tipo (otro tipo, todavía no empezó o ya se dio de baja). */
  porNoche: readonly (EstadoDeLaNoche | null)[];
}>;

export type DisponibilidadParaLaPantalla = Readonly<{
  sucursalId: string;
  /** Cada noche del rango (`aaaa-mm-dd`). */
  noches: readonly string[];
  tipos: readonly TipoConCupo[];
  /** Solo si se pidió un tipo: sus habitaciones, por nombre. */
  habitaciones: readonly HabitacionDelTipo[] | null;
}>;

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

/** El guard y el alcance comunes a las dos consultas. */
async function exigirMirarLaSucursal(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  reglas: DependenciasDeReservas["reglas"],
  accion: ClaveAccion,
  sucursal: string,
) {
  const permiso = await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  return exigirSucursal(await tx.autorizacion.sucursalesDelActor(contexto), aSucursalId(sucursal));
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
  const ocupaciones = await tx.disponibilidad.ocupaciones(empresaId, sucursal, desde, hasta);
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

/**
 * La disponibilidad (guard `habitaciones.ver`: es lo que ven los tres roles de Reservas; solo la sucursal pedida, si está en el alcance de quien mira): por tipo y por noche, cuántas
 * habitaciones hay libres, ocupadas y bloqueadas y, para un tipo, cada habitación. Solo cuentan las habitaciones que se ofrecen esa noche (ya empezaron y no se dieron de baja) y el tipo que les
 * rige esa noche. Lee la agenda (`ocupacion_de_agenda`), así que las estadías futuras se suman solas. Solo lee.
 */
export function crearConsultasDeDisponibilidad(dependencias: DependenciasDeReservas) {
  return {
    /**
     * «¿Qué le ofrezco a este grupo?» (guard `habitaciones.ver`): los tipos con una habitación libre todas las noches, primero los que alcanzan, y si la habitación elegida excede su capacidad.
     * Solo avisa y solo lee.
     */
    tiposParaElGrupo: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeTiposParaElGrupo,
    ): Promise<R<TiposParaElGrupo>> => {
      const { habitacionId, sucursalId: sucursal } = entrada;
      if (typeof sucursal !== "string" || !ES_UUID.test(sucursal)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      if (habitacionId !== undefined && !ES_UUID.test(habitacionId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const estadia = nochesDeLaEstadia(entrada.entrada, entrada.salida);
      if (!estadia.ok) return estadia;
      const grupo = personasDeLaEstadia(entrada.adultos, entrada.menores);
      if (!grupo.ok) return grupo;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<TiposParaElGrupo>> => {
          const puede = await exigirMirarLaSucursal(
            tx,
            contexto,
            dependencias.reglas,
            D.tiposParaElGrupo.accion,
            sucursal,
          );
          if (!puede.ok) return puede;
          let exceso: TiposParaElGrupo["exceso"] = null;
          if (habitacionId !== undefined) {
            const habitacion = await tx.habitaciones.porId(contexto.empresaId, habitacionId);
            if (habitacion === null || habitacion.sucursalId !== sucursal) {
              return err("HABITACION_NO_ENCONTRADA");
            }
            const hallado = await excesoDeLaEstadiaEnTx(tx, contexto.empresaId, {
              habitacionId,
              entrada: estadia.valor.entrada,
              salida: estadia.valor.salida,
              ...grupo.valor,
            });
            if (hallado !== null) {
              const tipos = await tx.disponibilidad.tipos(contexto.empresaId, sucursal);
              const nombre = tipos.find((t) => t.id === hallado.tipoId)?.nombre ?? "";
              exceso = { ...hallado, nombre };
            }
          }
          const rango = nochesDeLaDisponibilidad(estadia.valor.entrada, estadia.valor.salida);
          if (!rango.ok) return ok({ tipos: null, exceso });
          const candidatos = await candidatosDelRango(
            tx,
            contexto,
            sucursal,
            rango.valor.desde,
            rango.valor.hasta,
            nochesEntreFechas(rango.valor.desde, rango.valor.hasta),
          );
          return ok({ tipos: ordenarTiposParaElGrupo(candidatos, grupo.valor), exceso });
        },
      );
    },
    disponibilidad: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaDisponibilidad,
    ): Promise<R<DisponibilidadParaLaPantalla>> => {
      if (typeof entrada.sucursalId !== "string" || !ES_UUID.test(entrada.sucursalId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      if (
        entrada.tipoId !== undefined &&
        (typeof entrada.tipoId !== "string" || !ES_UUID.test(entrada.tipoId))
      ) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      const rango = nochesDeLaDisponibilidad(entrada.desde, entrada.hasta);
      if (!rango.ok) return rango;
      const sucursal = entrada.sucursalId;
      const tipoPedido = entrada.tipoId;
      return dependencias.transacciones.ejecutar(
        { contexto, ...LECTURA },
        async (tx): Promise<R<DisponibilidadParaLaPantalla>> => {
          const puede = await exigirMirarLaSucursal(
            tx,
            contexto,
            dependencias.reglas,
            D.disponibilidad.accion,
            sucursal,
          );
          if (!puede.ok) return puede;
          const { empresaId } = contexto;
          const tipos = await tx.disponibilidad.tipos(empresaId, sucursal);
          if (tipoPedido !== undefined && !tipos.some((t) => t.id === tipoPedido)) {
            return err("TIPO_NO_ENCONTRADO");
          }
          const habitaciones = await tx.disponibilidad.habitaciones(
            empresaId,
            sucursal,
            rango.valor.desde,
            rango.valor.hasta,
          );
          const ocupaciones = await tx.disponibilidad.ocupaciones(
            empresaId,
            sucursal,
            rango.valor.desde,
            rango.valor.hasta,
          );
          const filas = habitacionesPorNoche(rango.valor.noches, habitaciones, ocupaciones);
          const cupos = cuposPorTipo(rango.valor.noches.length, filas);
          return ok({
            sucursalId: sucursal,
            noches: rango.valor.noches,
            tipos: tipos.flatMap((tipo) => {
              const porNoche = cupos.get(tipo.id);
              if (porNoche === undefined || (tipoPedido !== undefined && tipo.id !== tipoPedido)) {
                return [];
              }
              return [
                { tipo: { id: tipo.id, nombre: tipo.nombre, activo: tipo.activa }, porNoche },
              ];
            }),
            habitaciones:
              tipoPedido === undefined
                ? null
                : filas.flatMap((fila) => {
                    const porNoche = fila.porNoche.map((n) =>
                      n !== null && n.tipoId === tipoPedido ? n.estado : null,
                    );
                    return porNoche.some((n) => n !== null)
                      ? [{ id: fila.habitacionId, nombre: fila.nombre, porNoche }]
                      : [];
                  }),
          });
        },
      );
    },
  };
}

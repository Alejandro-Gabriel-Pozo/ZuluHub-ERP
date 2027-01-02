import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import type { Capacidad } from "./habitaciones";
import { vigenteYProxima } from "./vigencia";

/**
 * Las reglas puras de «¿entra este grupo?»: el aviso por capacidad y la recomendación de tipo. El sistema AVISA y el negocio decide: nada de esto bloquea.
 * SUPUESTO (DEC-RES-223): excede si los adultos superan el máximo de adultos, los menores el de menores o el total las plazas del tipo que rige esa noche; las camas extra y las cunas no suman.
 */

export type Grupo = Readonly<{ adultos: number; menores: number }>;

export type TopesDelTipo = Pick<Capacidad, "maximoAdultos" | "maximoMenores" | "plazas">;

export function excedeLaCapacidad(grupo: Grupo, topes: TopesDelTipo): boolean {
  return (
    grupo.adultos > topes.maximoAdultos ||
    grupo.menores > topes.maximoMenores ||
    grupo.adultos + grupo.menores > topes.plazas
  );
}

/** Las noches de `[entrada, salida)`; `salida` no se ocupa. */
export function nochesEntreFechas(entrada: FechaCivil, salida: FechaCivil): readonly FechaCivil[] {
  const noches: FechaCivil[] = [];
  let noche = entrada;
  while (noche < salida) {
    noches.push(noche);
    const siguiente = sumarDiasCiviles(noche, 1);
    // Stryker disable next-line ConditionalExpression: equivalente; rama inalcanzable (las fechas del módulo van de 2000 a 2200 y sumar un día siempre da una fecha).
    if (!siguiente.ok) break;
    noche = siguiente.valor;
  }
  return noches;
}

export type CapacidadDeUnTipo = Readonly<{
  tipoId: string;
  vigenteDesde: string;
  capacidad: TopesDelTipo;
}>;

export type ExcesoDeCapacidad = Readonly<{
  /** La primera noche en la que el grupo no entra. */
  noche: string;
  tipoId: string;
  maximoAdultos: number;
  maximoMenores: number;
  plazas: number;
}>;

/** Los topes que rigen una noche para un tipo; `null` si esa noche el tipo todavía no tiene capacidad cargada. */
export function topesDeLaNoche(
  capacidades: readonly CapacidadDeUnTipo[],
  tipoId: string,
  noche: string,
): TopesDelTipo | null {
  const delTipo = capacidades.filter((c) => c.tipoId === tipoId);
  return vigenteYProxima(delTipo, noche).vigente?.capacidad ?? null;
}

/**
 * La primera noche en la que el grupo excede el tipo que le rige a la habitación, o `null` si entra todas. Una noche sin tipo o sin capacidad cargada no se puede comparar y no avisa.
 */
export function excesoDeCapacidad(
  noches: readonly string[],
  tiposDeLaHabitacion: readonly Readonly<{ tipoId: string; vigenteDesde: string }>[],
  capacidades: readonly CapacidadDeUnTipo[],
  grupo: Grupo,
): ExcesoDeCapacidad | null {
  for (const noche of noches) {
    const tipo = vigenteYProxima(tiposDeLaHabitacion, noche).vigente;
    if (tipo === null) continue;
    const topes = topesDeLaNoche(capacidades, tipo.tipoId, noche);
    if (topes === null || !excedeLaCapacidad(grupo, topes)) continue;
    return {
      noche,
      tipoId: tipo.tipoId,
      maximoAdultos: topes.maximoAdultos,
      maximoMenores: topes.maximoMenores,
      plazas: topes.plazas,
    };
  }
  return null;
}

export type TipoCandidato = Readonly<{
  tipoId: string;
  nombre: string;
  /** Las habitaciones de este tipo libres TODAS las noches pedidas. */
  habitacionesLibres: readonly string[];
  /** Los topes de cada noche pedida. */
  topesPorNoche: readonly TopesDelTipo[];
}>;

export type TipoOfrecido = Readonly<{
  tipoId: string;
  nombre: string;
  habitacionesLibres: readonly string[];
  /** Los topes más chicos del rango: son los que rigen para todo el grupo. */
  topes: TopesDelTipo;
  /**
   * Cuántas habitaciones libres de este tipo cubren al grupo (1: entra en una sola). `null`: con este tipo no se cubre. Es un consejo: no arma la reserva ni mira si están conectadas.
   */
  habitacionesNecesarias: number | null;
  recomendado: boolean;
}>;

const menor = (noches: readonly TopesDelTipo[], campo: keyof TopesDelTipo): number =>
  Math.min(...noches.map((t) => t[campo]));

const porNombre = (a: TipoOfrecido, b: TipoOfrecido): number =>
  a.nombre.localeCompare(b.nombre, "es", { numeric: true }) || a.tipoId.localeCompare(b.tipoId);

/**
 * El mínimo de habitaciones iguales que cubre adultos, menores y plazas, con al menos un adulto en cada una; `null` si no hay cantidad que alcance (no admite menores, o harían falta más
 * habitaciones que adultos).
 */
export function habitacionesQueCubren(grupo: Grupo, topes: TopesDelTipo): number | null {
  const adultosPorHabitacion = Math.min(topes.maximoAdultos, topes.plazas);
  if (adultosPorHabitacion < 1 || (grupo.menores > 0 && topes.maximoMenores < 1)) return null;
  const necesarias = Math.max(
    1,
    Math.ceil(grupo.adultos / adultosPorHabitacion),
    grupo.menores === 0 ? 0 : Math.ceil(grupo.menores / topes.maximoMenores),
    Math.ceil((grupo.adultos + grupo.menores) / topes.plazas),
  );
  return necesarias <= grupo.adultos ? necesarias : null;
}

/**
 * Los tipos con habitaciones libres todas las noches, en orden de conveniencia: primero los que cubren al grupo con MENOS habitaciones y, entre ellos, con menos plazas de sobra; al final los que
 * no lo cubren (el más grande primero). Se recomienda el primero que lo cubre. No mezcla tipos distintos.
 */
export function ordenarTiposParaElGrupo(
  candidatos: readonly TipoCandidato[],
  grupo: Grupo,
): readonly TipoOfrecido[] {
  const total = grupo.adultos + grupo.menores;
  const ofrecidos = candidatos
    .filter((c) => c.habitacionesLibres.length > 0 && c.topesPorNoche.length > 0)
    .map((c): TipoOfrecido => {
      const topes = {
        maximoAdultos: menor(c.topesPorNoche, "maximoAdultos"),
        maximoMenores: menor(c.topesPorNoche, "maximoMenores"),
        plazas: menor(c.topesPorNoche, "plazas"),
      };
      const necesarias = habitacionesQueCubren(grupo, topes);
      return {
        tipoId: c.tipoId,
        nombre: c.nombre,
        habitacionesLibres: c.habitacionesLibres,
        topes,
        habitacionesNecesarias:
          necesarias !== null && necesarias <= c.habitacionesLibres.length ? necesarias : null,
        recomendado: false,
      };
    });
  const sobrante = (t: TipoOfrecido): number =>
    (t.habitacionesNecesarias ?? 0) * t.topes.plazas - total;
  const cubren = ofrecidos
    .filter((t) => t.habitacionesNecesarias !== null)
    .sort(
      (a, b) =>
        (a.habitacionesNecesarias ?? 0) - (b.habitacionesNecesarias ?? 0) ||
        sobrante(a) - sobrante(b) ||
        porNombre(a, b),
    );
  const resto = ofrecidos
    .filter((t) => t.habitacionesNecesarias === null)
    .sort((a, b) => b.topes.plazas - a.topes.plazas || porNombre(a, b));
  return [...cubren.map((t, i) => (i === 0 ? { ...t, recomendado: true } : t)), ...resto];
}

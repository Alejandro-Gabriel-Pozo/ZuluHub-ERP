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
  alcanza: boolean;
  recomendado: boolean;
}>;

const menor = (noches: readonly TopesDelTipo[], campo: keyof TopesDelTipo): number =>
  Math.min(...noches.map((t) => t[campo]));

const porNombre = (a: TipoOfrecido, b: TipoOfrecido): number =>
  a.nombre.localeCompare(b.nombre, "es", { numeric: true }) || a.tipoId.localeCompare(b.tipoId);

/**
 * Los tipos con una habitación libre todas las noches: primero los que alcanzan (menos plazas de sobra primero) y después el resto (el más grande primero). Se recomienda el primero que
 * alcanza; si ninguno alcanza no hay recomendado y el primero de la lista es el más grande. No arma combinaciones de habitaciones.
 */
export function ordenarTiposParaElGrupo(
  candidatos: readonly TipoCandidato[],
  grupo: Grupo,
): readonly TipoOfrecido[] {
  const ofrecidos = candidatos
    .filter((c) => c.habitacionesLibres.length > 0 && c.topesPorNoche.length > 0)
    .map((c): TipoOfrecido => {
      const topes = {
        maximoAdultos: menor(c.topesPorNoche, "maximoAdultos"),
        maximoMenores: menor(c.topesPorNoche, "maximoMenores"),
        plazas: menor(c.topesPorNoche, "plazas"),
      };
      return {
        tipoId: c.tipoId,
        nombre: c.nombre,
        habitacionesLibres: c.habitacionesLibres,
        topes,
        alcanza: !excedeLaCapacidad(grupo, topes),
        recomendado: false,
      };
    });
  const alcanzan = ofrecidos
    .filter((t) => t.alcanza)
    .sort((a, b) => a.topes.plazas - b.topes.plazas || porNombre(a, b));
  const resto = ofrecidos
    .filter((t) => !t.alcanza)
    .sort((a, b) => b.topes.plazas - a.topes.plazas || porNombre(a, b));
  return [...alcanzan.map((t, i) => (i === 0 ? { ...t, recomendado: true } : t)), ...resto];
}

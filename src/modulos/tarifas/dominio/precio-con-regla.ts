import { importeDesdeTexto, sumar, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  variarPorcentaje,
  type PasoDeRedondeo,
} from "../../../primitivas/dinero/variacion-de-tarifa";
import { diaDeLaSemana } from "../../../primitivas/tiempo/dias";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";

/**
 * Qué precio queda para UNA unidad (una noche o un turno) después de la regla que manda (DEC-RES-052 y 053): feriado > día de la semana > base; dentro del nivel, la más específica.
 * Un solo lugar para las dos cotizaciones. Puro. Chequeo: `cotizar.test.ts` y `cotizar-turno.test.ts`.
 */
export type TipoDeRegla = "PORCENTAJE" | "SUMA_FIJA" | "REEMPLAZO";
export type Cuando = "DIA_DE_SEMANA" | "FERIADO";
/** De dónde salió el precio de un renglón: el valor base o la regla aplicada. Se copia a la reserva (dato para el revenue management, decisión del 19/11). */
export type OrigenDelPrecio = "BASE" | Cuando;

/** Lo que una regla puede alcanzar de un precio. Lo que no aplica a una unidad va en `null`. */
export type ValorAlcanzable = Readonly<{
  periodoId: string;
  productoId: string;
  categoriaId: string | null;
  clave: string;
  adultos: number | null;
  armadoId: string | null;
  /** Texto decimal con dos decimales. */
  importe: string;
}>;

export type ReglaAplicable = Readonly<{
  id: string;
  periodoId: string;
  cuando: Cuando;
  /** 1 = lunes … 7 = domingo; `null` en un feriado. */
  diaDeSemana: number | null;
  productoId: string;
  categoriaId: string | null;
  clave: string | null;
  adultos: number | null;
  armadoId: string | null;
  tipo: TipoDeRegla;
  valor: string;
}>;

/** ¿La regla alcanza a ese valor? Una dimensión nula de la regla es «todos». */
function alcanza(regla: ReglaAplicable, valor: ValorAlcanzable): boolean {
  return (
    regla.periodoId === valor.periodoId &&
    regla.productoId === valor.productoId &&
    (regla.categoriaId === null || regla.categoriaId === valor.categoriaId) &&
    (regla.clave === null || regla.clave === valor.clave) &&
    (regla.adultos === null || regla.adultos === valor.adultos) &&
    (regla.armadoId === null || regla.armadoId === valor.armadoId)
  );
}

/** Cuánto más específica es una regla: el tipo pesa más que la ocupación y la ocupación más que la cantidad o el armado, que nunca van juntos (orden lexicográfico, sin empates entre reglas distintas). */
function especificidad(regla: ReglaAplicable): number {
  return (
    (regla.categoriaId === null ? 0 : 4) +
    (regla.clave === null ? 0 : 2) +
    (regla.adultos === null && regla.armadoId === null ? 0 : 1)
  );
}

/** La regla que manda en esa fecha para ese valor: feriado > día de la semana; dentro del nivel, la más específica. `null` = vale la base. */
function reglaQueManda(
  reglas: readonly ReglaAplicable[],
  valor: ValorAlcanzable,
  fecha: FechaCivil,
  esFeriado: boolean,
): ReglaAplicable | null {
  const dia = diaDeLaSemana(fecha);
  const candidatas = reglas.filter((r) => alcanza(r, valor));
  const delNivel = (cuando: Cuando, aplica: (r: ReglaAplicable) => boolean) =>
    candidatas
      .filter((r) => r.cuando === cuando && aplica(r))
      .reduce<ReglaAplicable | null>(
        // Stryker disable next-line EqualityOperator: dos reglas que alcanzan al mismo valor con la misma especificidad tienen las mismas dimensiones y son la misma combinación, de la que rige una sola (`regla_vigencia_uk`): `>` y `>=` no se distinguen.
        (mejor, r) => (mejor === null || especificidad(r) > especificidad(mejor) ? r : mejor),
        null,
      );
  const deFeriado = esFeriado ? delNivel("FERIADO", () => true) : null;
  return deFeriado ?? delNivel("DIA_DE_SEMANA", (r) => r.diaDeSemana === dia);
}

/** El precio de una unidad con la regla aplicada, o `null` si da negativo. */
function precioConRegla(
  base: Importe,
  regla: ReglaAplicable | null,
  paso: PasoDeRedondeo,
): Importe | null {
  if (regla === null) return base;
  if (regla.tipo === "REEMPLAZO") return importeDesdeTexto(ARS, regla.valor);
  if (regla.tipo === "SUMA_FIJA") {
    const suma = sumar(base, importeDesdeTexto(ARS, regla.valor));
    return suma.unidades < 0n ? null : suma;
  }
  const variado = variarPorcentaje(base, regla.valor, paso);
  // La base valida la regla (`regla_tipo_ck`); una que no pasa la primitiva es un estado imposible y no se cotiza con ella.
  if (!variado.ok) throw new Error(`regla ${regla.id}: variación fuera de la lista admitida`);
  return variado.valor;
}

/** El precio de una unidad y la regla que lo dejó así, o `null` si da negativo (nunca un cero silencioso). */
export function precioDeLaUnidad<R extends ReglaAplicable>(
  reglas: readonly R[],
  valor: ValorAlcanzable,
  fecha: FechaCivil,
  esFeriado: boolean,
  paso: PasoDeRedondeo,
): Readonly<{ unitario: Importe; regla: ReglaAplicable | null }> | null {
  const regla = reglaQueManda(reglas, valor, fecha, esFeriado);
  const unitario = precioConRegla(importeDesdeTexto(ARS, valor.importe), regla, paso);
  return unitario === null ? null : { unitario, regla };
}

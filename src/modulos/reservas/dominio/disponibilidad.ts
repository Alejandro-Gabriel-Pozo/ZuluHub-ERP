import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { diasEntre } from "./bloqueos";
import { fechaDelModulo } from "./habitaciones";

/**
 * Las reglas puras de la disponibilidad de Reservas («qué habitaciones hay libres por noche y por tipo»). Una NOCHE es un día civil: la de la fecha de entrada cuenta y la de la fecha de
 * salida no (`[desde, hasta)`, igual que las ocupaciones y los bloqueos). Nada de horas ni de zona: las fechas son días del hotel (Argentina) y acá nunca pasan por `Date` con zona.
 * Una habitación se ofrece una noche si ya empezó (`activoDesde`) y todavía no se dio de baja (`inactivoDesde` es el primer día que ya no); en cada noche cuenta para el tipo que le rige esa noche
 * (el último cambio de tipo que ya empezó). Una ocupación de bloqueo es no habilitada y una de estadía, reservada (SUPUESTO DEC-RES-036: hasta que la 0173 agregue la estadía a la agenda, sin bloqueo se toma como estadía; R2 lo ajusta en un solo lugar).
 * Sin reloj, sin azar y sin I/O.
 */

/** Cuántas noches seguidas se miran de una vez (el tope del pedido). */
export const MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD = 62;

export type EstadoDeLaNoche = "LIBRE" | "OCUPADA" | "BLOQUEADA";

export type NochesDeLaDisponibilidad = Readonly<{
  desde: FechaCivil;
  hasta: FechaCivil;
  /** Cada noche, de la primera a la última. */
  noches: readonly FechaCivil[];
}>;

/** El rango pedido: dos fechas del módulo, `hasta` posterior a `desde` y hasta `MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD` noches. */
export function nochesDeLaDisponibilidad(
  desde: unknown,
  hasta: unknown,
): Resultado<NochesDeLaDisponibilidad, "FECHA_INVALIDA" | "RANGO_DE_NOCHES_INVALIDO"> {
  const d = fechaDelModulo(desde);
  if (!d.ok) return d;
  const h = fechaDelModulo(hasta);
  if (!h.ok) return h;
  const cantidad = diasEntre(d.valor, h.valor);
  if (cantidad < 1 || cantidad > MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD) {
    return err("RANGO_DE_NOCHES_INVALIDO");
  }
  const noches: FechaCivil[] = [];
  for (let i = 0; i < cantidad; i += 1) {
    const noche = sumarDiasCiviles(d.valor, i);
    // Nunca falla: las dos puntas ya son fechas del módulo (2000 a 2200).
    // Stryker disable next-line ConditionalExpression,StringLiteral: equivalente; rama inalcanzable (sumar de 0 a 61 días a una fecha de 2000 a 2200 siempre da una fecha).
    if (!noche.ok) return err("FECHA_INVALIDA");
    noches.push(noche.valor);
  }
  return ok({ desde: d.valor, hasta: h.valor, noches });
}

export type HabitacionParaLaDisponibilidad = Readonly<{
  id: string;
  nombre: string;
  /** El primer día que se ofrece. */
  activoDesde: string;
  /** El primer día que ya no se ofrece (`null`: sin baja). */
  inactivoDesde: string | null;
  /** Todas las asignaciones de tipo de la habitación, en cualquier orden. */
  tipos: readonly Readonly<{ tipoId: string; vigenteDesde: string }>[];
}>;

export type OcupacionParaLaDisponibilidad = Readonly<{
  habitacionId: string;
  /** La primera noche ocupada. */
  desde: string;
  /** El primer día libre otra vez. */
  hasta: string;
  /** `null`: no es un bloqueo (una estadía). */
  bloqueoId: string | null;
}>;

/** Lo que pasa con una habitación una noche en la que se ofrece: de qué tipo es y si está libre. */
export type NocheDeLaHabitacion = Readonly<{ tipoId: string; estado: EstadoDeLaNoche }>;

export type HabitacionPorNoche = Readonly<{
  habitacionId: string;
  nombre: string;
  /** Una entrada por noche, en el orden de las noches; `null` si esa noche no se ofrece (todavía no empezó, ya se dio de baja o aún no tiene tipo). */
  porNoche: readonly (NocheDeLaHabitacion | null)[];
}>;

/** El tipo que rige en `noche`: el de la última asignación que ya empezó (`null` si ninguna). */
function tipoDeLaNoche(
  asignaciones: readonly Readonly<{ tipoId: string; vigenteDesde: string }>[],
  noche: string,
): string | null {
  let elegida: Readonly<{ tipoId: string; vigenteDesde: string }> | null = null;
  for (const a of asignaciones) {
    // Stryker disable next-line EqualityOperator: equivalente; la base no admite dos asignaciones de la misma habitación con la misma fecha (`categoria_del_recurso_vigencia_uk`, 0168).
    if (a.vigenteDesde <= noche && (elegida === null || a.vigenteDesde > elegida.vigenteDesde)) {
      elegida = a;
    }
  }
  return elegida === null ? null : elegida.tipoId;
}

/** Cada habitación, noche por noche: de qué tipo es y si está libre, bloqueada u ocupada. Una habitación sin ninguna noche que se ofrezca no figura. */
export function habitacionesPorNoche(
  noches: readonly string[],
  habitaciones: readonly HabitacionParaLaDisponibilidad[],
  ocupaciones: readonly OcupacionParaLaDisponibilidad[],
): readonly HabitacionPorNoche[] {
  const porHabitacion = new Map<string, OcupacionParaLaDisponibilidad[]>();
  for (const o of ocupaciones) {
    const lista = porHabitacion.get(o.habitacionId);
    if (lista === undefined) porHabitacion.set(o.habitacionId, [o]);
    else lista.push(o);
  }
  const filas: HabitacionPorNoche[] = [];
  for (const h of habitaciones) {
    // Stryker disable next-line ArrayDeclaration: equivalente; un texto de relleno no tiene `desde` y el filtro de abajo lo descarta (`undefined <= noche` es falso).
    const propias = porHabitacion.get(h.id) ?? [];
    const porNoche = noches.map((noche): NocheDeLaHabitacion | null => {
      // Stryker disable next-line ConditionalExpression: equivalente; comparar una fecha en texto con `null` da falso (`"2027-01-10" >= null`), igual que la guarda.
      if (noche < h.activoDesde || (h.inactivoDesde !== null && noche >= h.inactivoDesde)) {
        return null;
      }
      const tipoId = tipoDeLaNoche(h.tipos, noche);
      if (tipoId === null) return null;
      const que = propias.filter((o) => o.desde <= noche && noche < o.hasta);
      const estado: EstadoDeLaNoche = que.some((o) => o.bloqueoId === null)
        ? "OCUPADA"
        : que.length > 0
          ? "BLOQUEADA"
          : "LIBRE";
      return { tipoId, estado };
    });
    if (porNoche.some((n) => n !== null)) {
      filas.push({ habitacionId: h.id, nombre: h.nombre, porNoche });
    }
  }
  return filas;
}

export type CupoDeLaNoche = Readonly<{
  /** Las habitaciones del tipo que se ofrecen esa noche (activas: ya empezaron y no se dieron de baja). */
  total: number;
  /** No habilitadas: sacadas de la venta esa noche por un bloqueo. */
  bloqueadas: number;
  /** `total` − `bloqueadas`: las que se pueden vender esa noche. */
  habilitadas: number;
  /** Reservadas u ocupadas por una estadía. */
  ocupadas: number;
  /** Habilitadas y sin reserva: `habilitadas` − `ocupadas`. */
  libres: number;
  /** `ocupadas` ÷ `habilitadas`, entero de 0 a 100; 0 si no hay habilitadas. */
  ocupacionPorcentaje: number;
}>;

/**
 * La ocupación en por ciento entero: `ocupadas` ÷ `habilitadas` × 100 redondeado al entero más cercano, con la mitad hacia arriba (12,5 % → 13 %). Cuenta de enteros (sin decimales
 * flotantes). Sin habilitadas no se divide: 0 %.
 */
export function ocupacionEnPorcentaje(ocupadas: number, habilitadas: number): number {
  if (habilitadas <= 0) return 0;
  return Math.floor((200 * ocupadas + habilitadas) / (2 * habilitadas));
}

/**
 * El cupo de cada tipo, noche por noche (el orden de las noches). Solo los tipos que tienen alguna habitación en el rango. Todo se cuenta por HABITACIÓN, nunca por cómo se arma (single o
 * doble a demanda): el armado que admite una habitación se sumará después como un filtro sobre `filas`, antes de contar.
 */
export function cuposPorTipo(
  cantidadDeNoches: number,
  filas: readonly HabitacionPorNoche[],
): ReadonlyMap<string, readonly CupoDeLaNoche[]> {
  const cuentas = new Map<string, { libres: number; ocupadas: number; bloqueadas: number }[]>();
  for (const fila of filas) {
    fila.porNoche.forEach((noche, i) => {
      if (noche === null) return;
      let cupos = cuentas.get(noche.tipoId);
      if (cupos === undefined) {
        cupos = Array.from({ length: cantidadDeNoches }, () => ({
          libres: 0,
          ocupadas: 0,
          bloqueadas: 0,
        }));
        cuentas.set(noche.tipoId, cupos);
      }
      const cupo = cupos[i];
      if (cupo === undefined) return;
      if (noche.estado === "LIBRE") cupo.libres += 1;
      else if (noche.estado === "OCUPADA") cupo.ocupadas += 1;
      else cupo.bloqueadas += 1;
    });
  }
  const resultado = new Map<string, readonly CupoDeLaNoche[]>();
  for (const [tipoId, cupos] of cuentas) {
    resultado.set(
      tipoId,
      cupos.map((c) => {
        const habilitadas = c.libres + c.ocupadas;
        return {
          total: habilitadas + c.bloqueadas,
          bloqueadas: c.bloqueadas,
          habilitadas,
          ocupadas: c.ocupadas,
          libres: c.libres,
          ocupacionPorcentaje: ocupacionEnPorcentaje(c.ocupadas, habilitadas),
        };
      }),
    );
  }
  return resultado;
}

import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { horaDelDiaDesdeTexto, type HoraDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * Las reglas puras de los tipos de habitación y las habitaciones (Reservas, PR-1). Cada límite vive acá una vez y la base lo repite (0168); `reservas-habitaciones-migracion.test.ts`
 * compara los dos. Sin reloj, sin azar y sin I/O: el «hoy» entra como dato.
 */

/** Cómo se vende el tipo: por noche de hospedaje o como locación (H2; sin valor por defecto: se elige al crearlo). */
export const ENCUADRES_DE_TIPO = ["HOSPEDAJE", "LOCACION"] as const;
export type EncuadreDeTipo = (typeof ENCUADRES_DE_TIPO)[number];

export function esEncuadreDeTipo(valor: unknown): valor is EncuadreDeTipo {
  // Stryker disable next-line ConditionalExpression: equivalente; `includes` sobre una lista de textos da falso para todo lo que no es texto.
  return typeof valor === "string" && (ENCUADRES_DE_TIPO as readonly string[]).includes(valor);
}

/** Las horas de entrada y salida que propone una habitación nueva (las mismas que el `DEFAULT` de la base). */
export const HORA_DE_ENTRADA_POR_DEFECTO = "14:00" as HoraDelDia;
export const HORA_DE_SALIDA_POR_DEFECTO = "10:00" as HoraDelDia;

/** El rango de fechas que acepta el módulo (el mismo `CHECK` de la base): fuera de él es un error de carga, no una fecha real del hotel. */
export const PRIMERA_FECHA = "2000-01-01" as FechaCivil;
export const ULTIMA_FECHA = "2200-12-31" as FechaCivil;

/** Una fecha civil válida dentro del rango del módulo. */
export function fechaDelModulo(texto: unknown): Resultado<FechaCivil, "FECHA_INVALIDA"> {
  if (typeof texto !== "string") return err("FECHA_INVALIDA");
  const fecha = fechaCivilDesdeTexto(texto);
  if (!fecha.ok || fecha.valor < PRIMERA_FECHA || fecha.valor > ULTIMA_FECHA) {
    return err("FECHA_INVALIDA");
  }
  return ok(fecha.valor);
}

/** Una hora `HH:MM` (la base guarda `time` y exige segundos en cero). */
export function horaDelModulo(texto: unknown): Resultado<HoraDelDia, "HORA_INVALIDA"> {
  if (typeof texto !== "string") return err("HORA_INVALIDA");
  const hora = horaDelDiaDesdeTexto(texto);
  return hora.ok ? ok(hora.valor) : err("HORA_INVALIDA");
}

/**
 * La capacidad de un tipo (H3): cuántos adultos y menores entran como máximo, cuántas plazas (lugares para dormir), cuántas de ellas son en cama compartida, cuántas camas
 * extra y cuántas cunas se pueden sumar. Los menores y los adultos nunca superan las plazas más las camas extra.
 */
export type Capacidad = Readonly<{
  maximoAdultos: number;
  maximoMenores: number;
  plazas: number;
  plazasEnCamaCompartida: number;
  maximoCamasExtra: number;
  maximoCunas: number;
}>;

export const LIMITES_DE_LA_CAPACIDAD = {
  maximoAdultos: { minimo: 1, maximo: 99 },
  maximoMenores: { minimo: 0, maximo: 99 },
  plazas: { minimo: 1, maximo: 99 },
  maximoCamasExtra: { minimo: 0, maximo: 9 },
  maximoCunas: { minimo: 0, maximo: 9 },
} as const;

const entero = (valor: unknown, minimo: number, maximo: number): valor is number =>
  // Stryker disable next-line ConditionalExpression: equivalente; `Number.isInteger` da falso para todo lo que no es un número.
  typeof valor === "number" && Number.isInteger(valor) && valor >= minimo && valor <= maximo;

/** Valida la capacidad completa: cada número en su rango (lista de lo PERMITIDO) y las dos relaciones entre ellos. Devuelve una copia con solo los campos conocidos. */
export function capacidadValida(entrada: unknown): Resultado<Capacidad, "CAPACIDAD_INVALIDA"> {
  if (typeof entrada !== "object" || entrada === null) return err("CAPACIDAD_INVALIDA");
  const c = entrada as Record<string, unknown>;
  const L = LIMITES_DE_LA_CAPACIDAD;
  if (
    !entero(c["maximoAdultos"], L.maximoAdultos.minimo, L.maximoAdultos.maximo) ||
    !entero(c["maximoMenores"], L.maximoMenores.minimo, L.maximoMenores.maximo) ||
    !entero(c["plazas"], L.plazas.minimo, L.plazas.maximo) ||
    !entero(c["maximoCamasExtra"], L.maximoCamasExtra.minimo, L.maximoCamasExtra.maximo) ||
    !entero(c["maximoCunas"], L.maximoCunas.minimo, L.maximoCunas.maximo)
  ) {
    return err("CAPACIDAD_INVALIDA");
  }
  const plazas = c["plazas"];
  const extra = c["maximoCamasExtra"];
  if (!entero(c["plazasEnCamaCompartida"], 0, plazas)) return err("CAPACIDAD_INVALIDA");
  if (c["maximoAdultos"] > plazas + extra || c["maximoMenores"] > plazas + extra) {
    return err("CAPACIDAD_INVALIDA");
  }
  return ok({
    maximoAdultos: c["maximoAdultos"],
    maximoMenores: c["maximoMenores"],
    plazas,
    plazasEnCamaCompartida: c["plazasEnCamaCompartida"],
    maximoCamasExtra: extra,
    maximoCunas: c["maximoCunas"],
  });
}

export function mismaCapacidad(a: Capacidad, b: Capacidad): boolean {
  return (
    a.maximoAdultos === b.maximoAdultos &&
    a.maximoMenores === b.maximoMenores &&
    a.plazas === b.plazas &&
    a.plazasEnCamaCompartida === b.plazasEnCamaCompartida &&
    a.maximoCamasExtra === b.maximoCamasExtra &&
    a.maximoCunas === b.maximoCunas
  );
}

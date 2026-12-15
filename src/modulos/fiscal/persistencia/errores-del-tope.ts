import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";

/**
 * Las restricciones de `tope_de_consumidor_final` (migración 0153) y el motivo tipado al que se traduce cada una (ADR-004). El dominio y el caso de uso ya validan antes de escribir: esto
 * es la SEGUNDA barrera, ante una carrera (dos cargas con el mismo número, dos anulaciones de la misma versión) o una carga a mano que se saltee el código. Una restricción nunca sale como un
 * error genérico sin nombre. `NO_TRADUCIDA`: la base la impone y el código no la deja pasar (un defecto, no un caso de negocio). Lo comprueba `test/integracion/tope-de-consumidor-final-migracion.test.ts`
 * contra el catálogo de la base.
 */
export const ERRORES_DEL_TOPE_POR_RESTRICCION = {
  tope_de_consumidor_final_pkey: "NO_TRADUCIDA",
  // Otra carga entró con el mismo número entre la lectura y la escritura: se reintenta con la foto nueva (lo hace la plantilla una vez).
  tope_de_consumidor_final_numero_uk: "VERSION_CONCURRENTE",
  tope_de_consumidor_final_numero_ck: "NO_TRADUCIDA",
  tope_de_consumidor_final_importe_ck: "IMPORTE_INVALIDO",
  tope_de_consumidor_final_moneda_ck: "MONEDA_INVALIDA",
  tope_de_consumidor_final_norma_ck: "NORMA_INVALIDA",
  tope_de_consumidor_final_motivo_ck: "MOTIVO_INVALIDO",
  tope_de_consumidor_final_origen_ck: "NO_TRADUCIDA",
  tope_de_consumidor_final_anula_ck: "ANULACION_INVALIDA",
  tope_de_consumidor_final_anula_fkey: "VERSION_A_ANULAR_NO_ENCONTRADA",
  tope_de_consumidor_final_anula_uk: "VERSION_YA_ANULADA",
  // Los lanza el disparador `tope_de_consumidor_final_validar_alta` con `CONSTRAINT = '...'` (SQLSTATE 23514).
  tope_de_consumidor_final_numero_invalido: "VERSION_CONCURRENTE",
  tope_de_consumidor_final_anula_invalida: "ANULACION_INVALIDA",
  tope_de_consumidor_final_retroactivo: "VIGENCIA_RETROACTIVA",
} as const satisfies Readonly<Record<string, string>>;

/** Los nombres que lanza el disparador con `ERRCODE '23514'`. */
export const RESTRICCIONES_DE_DISPARADORES_DEL_TOPE = [
  "tope_de_consumidor_final_numero_invalido",
  "tope_de_consumidor_final_anula_invalida",
  "tope_de_consumidor_final_retroactivo",
] as const satisfies readonly (keyof typeof ERRORES_DEL_TOPE_POR_RESTRICCION)[];

type Mapa = typeof ERRORES_DEL_TOPE_POR_RESTRICCION;

/** Todo motivo al que puede traducirse una restricción del tope. */
export type ErrorDelTopePorRestriccion = Exclude<Mapa[keyof Mapa], "NO_TRADUCIDA">;

const esErrorDePersistencia = (error: unknown): error is ErrorDePersistencia =>
  typeof error === "object" && error !== null && "tipo" in error;

/** El motivo de la restricción que saltó, o `null` si no tiene (o el error no es de una restricción del tope). */
export function errorDelTopeDeRestriccion(
  error: ErrorDePersistencia,
): ErrorDelTopePorRestriccion | null {
  if (error.tipo !== "Unicidad" && error.tipo !== "Check" && error.tipo !== "Referencia") {
    return null;
  }
  if (error.restriccion === null) return null;
  // `hasOwn`: un nombre como "constructor" no puede salir del prototipo del objeto.
  if (!Object.hasOwn(ERRORES_DEL_TOPE_POR_RESTRICCION, error.restriccion)) return null;
  const codigo = (ERRORES_DEL_TOPE_POR_RESTRICCION as Readonly<Record<string, string>>)[
    error.restriccion
  ];
  return codigo === undefined || codigo === "NO_TRADUCIDA"
    ? null
    : (codigo as ErrorDelTopePorRestriccion);
}

/**
 * Si el resultado es una restricción del tope que el caso de uso admite, la vuelve su motivo; todo lo demás (éxitos, errores de negocio, errores de la base que no son
 * restricciones del tope, restricciones no admitidas) pasa sin cambios. Nada se traga ni se disfraza.
 */
export function traducirErroresDelTope<T, E, C extends ErrorDelTopePorRestriccion>(
  resultado: Resultado<T, E | ErrorDePersistencia>,
  admitidos: readonly C[],
): Resultado<T, E | C | ErrorDePersistencia> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const codigo = errorDelTopeDeRestriccion(resultado.error);
  const admitido = admitidos.find((a) => a === codigo);
  return admitido === undefined ? resultado : err(admitido);
}

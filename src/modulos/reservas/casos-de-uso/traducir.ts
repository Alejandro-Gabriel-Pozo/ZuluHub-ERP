import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { ERRORES_DE_RESERVAS_POR_RESTRICCION } from "../persistencia/errores-por-restriccion";
import type { ErrorDeReservas } from "./errores";

/**
 * Traducción de las restricciones de la base a errores de negocio (ADR-004), con el mapa de este módulo. Cada caso de uso declara cuáles de esos errores forman parte de SU contrato;
 * una restricción que no declara (o que no tiene error de negocio, `NO_TRADUCIDA`) sale como el `ErrorDePersistencia` tipado que ya es: nunca se traga ni se disfraza.
 */
function esErrorDePersistencia(error: unknown): error is ErrorDePersistencia {
  return typeof error === "object" && error !== null && "tipo" in error;
}

function errorDeNegocioDeRestriccion(error: ErrorDePersistencia): string | null {
  if (
    error.tipo !== "Unicidad" &&
    error.tipo !== "Referencia" &&
    error.tipo !== "Check" &&
    error.tipo !== "Superposicion"
  ) {
    return null;
  }
  // Stryker disable next-line ConditionalExpression: equivalente; el mapa no tiene la clave «null», así que `hasOwn` de la línea siguiente ya devuelve `null`.
  if (error.restriccion === null) return null;
  // `hasOwn`: un nombre como "constructor" no puede salir del prototipo del objeto.
  // Stryker disable next-line ConditionalExpression: equivalente para `traducirErrores`; lo que sale del prototipo es una función, que ningún caso admite (`admitidos` son textos).
  if (!Object.hasOwn(ERRORES_DE_RESERVAS_POR_RESTRICCION, error.restriccion)) return null;
  const codigo = ERRORES_DE_RESERVAS_POR_RESTRICCION[error.restriccion];
  // Stryker disable next-line ConditionalExpression: equivalente; con `hasOwn` ya comprobado el código nunca es `undefined` (el mapa solo tiene textos).
  return codigo === undefined || codigo === "NO_TRADUCIDA" ? null : codigo;
}

export function traducirErrores<T, E, C extends ErrorDeReservas>(
  resultado: Resultado<T, E | ErrorDePersistencia>,
  admitidos: readonly C[],
): Resultado<T, E | C | ErrorDePersistencia> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const codigo = errorDeNegocioDeRestriccion(resultado.error);
  const admitido = admitidos.find((a) => a === codigo);
  return admitido === undefined ? resultado : err(admitido);
}

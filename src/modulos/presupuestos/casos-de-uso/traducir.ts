import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import { esErrorDePersistencia, type ErrorDePersistencia } from "../../../puertos/transacciones";

/**
 * La única restricción de 0216 que llega como error de negocio: la sucursal que no es de la empresa (quien tiene alcance «todas» pasa el alcance y la frena la clave foránea). Lo demás lo decide
 * antes el caso de uso; si igual llega, sale como el error de persistencia tipado, sin disfrazar.
 */
export function traducirSucursal<T, E>(
  resultado: Resultado<T, E | ErrorDePersistencia>,
): Resultado<T, E | ErrorDePersistencia | "SUCURSAL_NO_ENCONTRADA"> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const error = resultado.error;
  return error.tipo === "Referencia" && error.restriccion === "presupuesto_sucursal_fkey"
    ? err("SUCURSAL_NO_ENCONTRADA")
    : resultado;
}

/**
 * Un segundo reemplazo del mismo presupuesto (`presupuesto_reemplaza_uk`): hoy no se llega, porque el anterior se toma con bloqueo y el que pierde ya lo ve anulado. Si igual la base lo frena,
 * sale con el mismo código que ese caso y no como error de persistencia crudo.
 */
export function traducirReemplazo<T, E>(
  resultado: Resultado<T, E | ErrorDePersistencia>,
): Resultado<T, E | ErrorDePersistencia | "ESTADO_NO_LO_PERMITE"> {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const error = resultado.error;
  return error.tipo === "Unicidad" && error.restriccion === "presupuesto_reemplaza_uk"
    ? err("ESTADO_NO_LO_PERMITE")
    : resultado;
}

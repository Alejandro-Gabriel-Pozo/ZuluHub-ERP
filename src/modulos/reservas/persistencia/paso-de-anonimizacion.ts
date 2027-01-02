import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ReservasDb } from "./esquema";
import { crearRepositorioDeConsultas } from "./repositorio-de-consultas";
import { crearRepositorioDeEstadias } from "./repositorio-de-estadias";

/**
 * El paso de Reservas cuando Clientes anonimiza una parte (0178): vacía las copias de datos personales de las estadías y de las consultas de alojamiento vinculadas a ella, en la MISMA transacción (si falla, la parte no
 * se anonimiza). Nunca impide la anonimización: las estadías no son un impedimento. Repetible: lo ya vaciado no se toca. Previene: dejar el nombre, el teléfono o el documento de una
 * persona anonimizada vivos en una estadía. Chequeo: `test/integracion/reservas-estadia-cliente-anonimizar.test.ts`.
 */
export type PasoDeAnonimizacionDeReservas = (
  empresa: EmpresaId,
  parteId: string,
  ahora: Date,
) => Promise<Resultado<null, ErrorDePersistencia>>;

export function crearPasoDeAnonimizacionDeReservas(db: {
  withTables<T extends object>(): Kysely<T & ReservasDb>;
}): PasoDeAnonimizacionDeReservas {
  const estadias = crearRepositorioDeEstadias(db.withTables<ReservasDb>());
  const consultas = crearRepositorioDeConsultas(db.withTables<ReservasDb>());
  return async (empresa, parteId, ahora) => {
    await estadias.anonimizarDeLaParte(empresa, parteId, ahora);
    await consultas.anonimizarDeLaParte(empresa, parteId, ahora);
    return ok(null);
  };
}

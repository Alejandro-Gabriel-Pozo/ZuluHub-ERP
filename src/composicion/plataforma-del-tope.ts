import {
  crearAuditoriaDePlataformaDePostgres,
  type AuditoriaDePlataformaDb,
} from "../adaptadores/postgres/auditoria-de-plataforma";
import {
  crearAutorizacionDePlataformaDePostgres,
  type AutorizacionDePlataformaDb,
} from "../adaptadores/postgres/autorizacion-de-plataforma";
import {
  crearIdempotenciaDePostgres,
  type IdempotenciaDb,
} from "../adaptadores/postgres/idempotencia";
import type {
  ConfiguracionDeTransacciones,
  TransaccionesDePostgres,
} from "../adaptadores/postgres/transacciones";
import type { ReglasDePlataforma } from "../capacidades/permisos/plataforma";
import { crearRepositorioDelTope, type TopesDb } from "../modulos/fiscal/publico";
import type { TxDelTope } from "../plataforma/casos-de-uso/cargar-tope-de-consumidor-final";
import { crearCasosDeUsoDelTope } from "../plataforma/casos-de-uso/casos-del-tope";

/** Cómo `armarPlataforma` arma las transacciones de cada grupo: perezosas, con sus pools registrados para `cerrar`. */
type TransaccionesDe = <Tx>(
  armar: ConfiguracionDeTransacciones<Tx>["armar"],
) => () => TransaccionesDePostgres<Tx>;

/**
 * El tope de consumidor final sin identificar (PR-VFCP-TOPE-CF): un dato global de la plataforma, de solo inserción. Sus casos de uso comparten una transacción con el repositorio del tope,
 * la autorización, la auditoría de plataforma y la idempotencia. Vive en su archivo para que `plataforma.ts` no pase el tope de líneas.
 */
export function armarCasosDelTope(transaccionesDe: TransaccionesDe, reglas: ReglasDePlataforma) {
  const transacciones = transaccionesDe<TxDelTope>((db, contexto) => ({
    tope: crearRepositorioDelTope(db.withTables<TopesDb>()),
    autorizacionDePlataforma: crearAutorizacionDePlataformaDePostgres(
      db.withTables<AutorizacionDePlataformaDb>(),
    ),
    auditoriaDePlataforma: crearAuditoriaDePlataformaDePostgres(
      db.withTables<AuditoriaDePlataformaDb>(),
      contexto,
    ),
    idempotencia: crearIdempotenciaDePostgres(db.withTables<IdempotenciaDb>(), contexto),
  }));
  return crearCasosDeUsoDelTope({ transacciones: transacciones(), reglas });
}

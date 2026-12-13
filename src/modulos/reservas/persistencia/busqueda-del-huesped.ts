import { sql, type Kysely } from "kysely";
import { hayAlgunaSenal, senalesDelHuesped } from "../dominio/huesped-recurrente";
import type { ReservasDb } from "./esquema";
import type { RepositorioDeEstadias } from "./tipos-de-estadias";

/** «¿Este huésped ya se alojó?» (DEC-RES-045): aparte de `repositorio-de-estadias.ts` por el largo del archivo; el repositorio principal lo suma tal cual. */

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearBusquedaDelHuesped(
  db: Kysely<ReservasDb>,
): Pick<RepositorioDeEstadias, "huespedYaSeAlojo"> {
  return {
    async huespedYaSeAlojo(empresa, datos, excluirEstadiaId) {
      const senales = senalesDelHuesped(datos);
      if (!hayAlgunaSenal(senales)) return false;
      if (excluirEstadiaId !== undefined && !ES_UUID.test(excluirEstadiaId)) return false;
      // Cada condición usa su índice parcial de la migración 0177; el teléfono, EXACTAMENTE la expresión indexada.
      let busqueda = db
        .selectFrom("estadia")
        .select(sql<number>`1`.as("uno"))
        .where("empresa_id", "=", empresa)
        .where("estado", "in", ["EN_CASA", "FINALIZADA"])
        .where((eb) =>
          eb.or([
            ...(senales.documento === null
              ? []
              : [
                  eb.and([
                    eb("documento_tipo", "=", senales.documento.tipo),
                    eb("documento_numero", "=", senales.documento.numero),
                  ]),
                ]),
            ...(senales.telefono === null
              ? []
              : [
                  eb.and([
                    eb("telefono", "is not", null),
                    eb(
                      sql<string>`right(regexp_replace(telefono, '\\D', '', 'g'), 10)`,
                      "=",
                      senales.telefono,
                    ),
                  ]),
                ]),
            ...(senales.email === null ? [] : [eb("email", "=", senales.email)]),
          ]),
        );
      if (excluirEstadiaId !== undefined) busqueda = busqueda.where("id", "<>", excluirEstadiaId);
      return (await busqueda.limit(1).executeTakeFirst()) !== undefined;
    },
  };
}

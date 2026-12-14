import { sql, type Kysely } from "kysely";
import { ESTADIA_ANONIMIZADA_TEXTO } from "../dominio/estadias";
import { hayAlgunaSenal, senalesDelHuesped } from "../dominio/huesped-recurrente";
import type { ReservasDb } from "./esquema";
import type { RepositorioDeEstadiasCliente } from "./tipos-de-estadias-cliente";

/**
 * Lo de las estadías que toca al cliente (0177 y 0178), aparte de `repositorio-de-estadias.ts` por el largo del archivo: reconocer al huésped que ya se alojó, vincular la estadía (o todas las
 * de una reserva) con su cliente y vaciar los datos personales al anonimizar al cliente. El repositorio principal lo suma tal cual. Los tipos, en `tipos-de-estadias-cliente.ts`.
 */

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function crearRepositorioDeEstadiasCliente(
  db: Kysely<ReservasDb>,
): RepositorioDeEstadiasCliente {
  return {
    async vincularConCliente(empresa, id, parteId) {
      if (!ES_UUID.test(id)) return "NO_EXISTE";
      const actual = await db
        .selectFrom("estadia")
        .select("parte_id")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (actual === undefined) return "NO_EXISTE";
      if (actual.parte_id === parteId) return "YA_ESTABA";
      if (actual.parte_id !== null) return "OTRA_PARTE";
      const filas = await db
        .updateTable("estadia")
        .set({ parte_id: parteId })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("parte_id", "is", null)
        .returning("id")
        .execute();
      // La fila está bloqueada por esta transacción: que no cambie es una base inconsistente, no una carrera.
      if (filas.length !== 1) throw new Error("reservas: la estadía bloqueada no se pudo vincular");
      return "VINCULADA";
    },
    async vincularLasDeLaReserva(empresa, reservaId, parteId) {
      if (!ES_UUID.test(reservaId)) return { estado: "NO_EXISTE" };
      // Todas las estadías de la reserva se toman `FOR UPDATE` en el mismo orden (por id): dos vínculos a la vez se serializan sin trabarse y el segundo ve lo que dejó el primero.
      const actuales = await db
        .selectFrom("estadia")
        .select(["id", "sucursal_id", "parte_id"])
        .where("empresa_id", "=", empresa)
        .where("reserva_id", "=", reservaId)
        .orderBy("id")
        .forUpdate()
        .execute();
      if (actuales.length === 0) return { estado: "NO_EXISTE" };
      if (actuales.some((e) => e.parte_id !== null && e.parte_id !== parteId)) {
        return { estado: "OTRA_PARTE" };
      }
      const sinCliente = actuales.filter((e) => e.parte_id === null);
      if (sinCliente.length === 0) return { estado: "YA_ESTABAN" };
      const filas = await db
        .updateTable("estadia")
        .set({ parte_id: parteId })
        .where("empresa_id", "=", empresa)
        .where(
          "id",
          "in",
          sinCliente.map((e) => e.id),
        )
        .where("parte_id", "is", null)
        .returning("id")
        .execute();
      // Las filas están bloqueadas por esta transacción: que alguna no cambie es una base inconsistente, no una carrera.
      if (filas.length !== sinCliente.length) {
        throw new Error("reservas: las estadías bloqueadas no se pudieron vincular");
      }
      return {
        estado: "VINCULADAS",
        vinculadas: sinCliente.map((e) => ({ id: e.id, sucursalId: e.sucursal_id })),
      };
    },
    async anonimizarDeLaParte(empresa, parteId, ahora) {
      const filas = await db
        .updateTable("estadia")
        .set({
          titular: ESTADIA_ANONIMIZADA_TEXTO,
          telefono: null,
          email: null,
          documento_tipo: null,
          documento_numero: null,
          nota: null,
          anonimizada_en: ahora,
        })
        .where("empresa_id", "=", empresa)
        .where("parte_id", "=", parteId)
        .where("anonimizada_en", "is", null)
        .returning("id")
        .execute();
      return filas.length;
    },
    async huespedYaSeAlojo(empresa, datos, excluirEstadiaId, excluirReservaId) {
      const senales = senalesDelHuesped(datos);
      if (!hayAlgunaSenal(senales)) return false;
      if (excluirEstadiaId !== undefined && !ES_UUID.test(excluirEstadiaId)) return false;
      if (excluirReservaId !== undefined && !ES_UUID.test(excluirReservaId)) return false;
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
      // Las habitaciones de una misma reserva comparten los datos del titular: no se reconocen entre sí.
      if (excluirReservaId !== undefined) {
        busqueda = busqueda.where((eb) =>
          eb.or([eb("reserva_id", "is", null), eb("reserva_id", "<>", excluirReservaId)]),
        );
      }
      return (await busqueda.limit(1).executeTakeFirst()) !== undefined;
    },
  };
}

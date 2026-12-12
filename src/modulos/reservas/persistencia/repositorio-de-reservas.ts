import type { Kysely } from "kysely";
import type { ReservasDb } from "./esquema";
import type { RepositorioDeReservas, Reserva } from "./tipos-de-reservas";

export type { AltaDeReserva, RepositorioDeReservas, Reserva } from "./tipos-de-reservas";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const aReserva = (f: {
  id: string;
  sucursal_id: string;
  numero: number;
  nota: string | null;
  creada_por: string;
}): Reserva => ({
  id: f.id,
  sucursalId: f.sucursal_id,
  numero: f.numero,
  nota: f.nota,
  creadaPor: f.creada_por,
});

const COLUMNAS = ["id", "sucursal_id", "numero", "nota", "creada_por"] as const;

export function crearRepositorioDeReservas(db: Kysely<ReservasDb>): RepositorioDeReservas {
  return {
    async asegurarContador(empresa, sucursalId) {
      await db
        .insertInto("contador_de_reserva")
        .values({ empresa_id: empresa, sucursal_id: sucursalId, ultimo: 0 })
        .onConflict((oc) => oc.doNothing())
        .execute();
    },
    async tomarNumero(empresa, sucursalId) {
      const fila = await db
        .updateTable("contador_de_reserva")
        .set((eb) => ({ ultimo: eb("ultimo", "+", 1) }))
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursalId)
        .returning("ultimo")
        .executeTakeFirst();
      // Sin fila no hay número: el contador se asegura antes y la empresa y la sucursal las valida la base.
      if (fila === undefined) throw new Error("falta el contador de reservas de la sucursal");
      return fila.ultimo;
    },
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("reserva")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          numero: alta.numero,
          nota: alta.nota,
          creada_por: alta.creadaPor,
          dada_de_alta_en: alta.dadaDeAltaEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning(COLUMNAS)
        .executeTakeFirst();
      return fila === undefined ? undefined : aReserva(fila);
    },
    async porId(empresa, id) {
      if (!ES_UUID.test(id)) return null;
      const fila = await db
        .selectFrom("reserva")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aReserva(fila);
    },
  };
}

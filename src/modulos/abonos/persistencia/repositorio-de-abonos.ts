import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { MesCalendario } from "../../../primitivas/tiempo/mes-calendario";
import type { AbonosDb } from "./esquema";

export type Abono = Readonly<{
  id: string;
  sucursalId: string;
  parteId: string;
  productoId: string;
  desdeMes: MesCalendario;
  /** El último mes que se cobra; `null` = sigue. */
  hastaMes: MesCalendario | null;
  version: number;
}>;

export type AbonoNuevo = Readonly<{
  id: string;
  sucursalId: string;
  parteId: string;
  productoId: string;
  desdeMes: MesCalendario;
  creadoPor: string;
  ahora: Date;
}>;

export type CuotaParaCobrar = Readonly<{
  id: string;
  abonoId: string;
  sucursalId: string;
  productoId: string;
  mes: MesCalendario;
  /** El último mes que cobra el abono; `null` = sigue. */
  hastaMes: MesCalendario | null;
  /** Texto decimal exacto, en ARS. */
  importe: string;
  /** El ticket del cobro vigente, o `null`. */
  ticketVigente: string | null;
  /** Cuántos cobros se le anularon: distingue un cobro nuevo de un reintento del anterior. */
  anulados: number;
}>;

export type RepositorioDeAbonos = Readonly<{
  cuota(empresa: EmpresaId, cuotaId: string): Promise<CuotaParaCobrar | null>;
  insertarCobro(
    empresa: EmpresaId,
    cobro: Readonly<{ cuotaId: string; ticketId: string; persona: string; ahora: Date }>,
  ): Promise<void>;
  /** Anula el cobro vigente de ese ticket y devuelve su cuota; `null` si el ticket no cobraba ninguna. */
  anularCobroDeTicket(
    empresa: EmpresaId,
    anulacion: Readonly<{ ticketId: string; persona: string; ahora: Date }>,
  ): Promise<Readonly<{ cobroId: string; cuotaId: string }> | null>;
  porId(empresa: EmpresaId, id: string): Promise<Abono | null>;
  /** El abono tomado `FOR UPDATE`: una baja o un cobro a la vez esperan. */
  bloquear(empresa: EmpresaId, id: string): Promise<Abono | null>;
  /** `false`: no entró porque ese id ya existe o porque el cliente ya tiene ese plan en alguno de esos meses. */
  insertar(empresa: EmpresaId, nuevo: AbonoNuevo): Promise<boolean>;
  darDeBaja(
    empresa: EmpresaId,
    abono: Abono,
    baja: Readonly<{ hastaMes: MesCalendario; persona: string; ahora: Date }>,
  ): Promise<Abono | null>;
  /** Los abonos de la sucursal que cobran ese mes, con `generada`: si ya tienen la cuota. En orden estable. */
  queCobran(
    empresa: EmpresaId,
    sucursalId: string,
    mes: MesCalendario,
  ): Promise<readonly Readonly<{ abonoId: string; productoId: string; generada: boolean }>[]>;
  /** `false`: ese abono ya tenía la cuota de ese mes. El importe va como texto decimal exacto. */
  insertarCuota(
    empresa: EmpresaId,
    cuota: Readonly<{
      sucursalId: string;
      abonoId: string;
      mes: MesCalendario;
      importe: string;
      persona: string;
      ahora: Date;
    }>,
  ): Promise<string | null>;
  /** El mes más avanzado con un cobro vigente, o `null`. */
  ultimoMesCobrado(empresa: EmpresaId, abonoId: string): Promise<MesCalendario | null>;
}>;

const comoMes = (fecha: string): MesCalendario => fecha.slice(0, 7) as MesCalendario;

export function crearRepositorioDeAbonos(db: Kysely<AbonosDb>): RepositorioDeAbonos {
  const consulta = (empresa: EmpresaId, id: string) =>
    db
      .selectFrom("abono")
      .select([
        "id",
        "sucursal_id",
        "parte_id",
        "producto_id",
        sql<string>`desde_mes::text`.as("desde"),
        sql<string | null>`hasta_mes::text`.as("hasta"),
        "version",
      ])
      .where("empresa_id", "=", empresa)
      .where("id", "=", id);
  const leer = (fila: Awaited<ReturnType<ReturnType<typeof consulta>["executeTakeFirst"]>>) =>
    fila === undefined
      ? null
      : {
          id: fila.id,
          sucursalId: fila.sucursal_id,
          parteId: fila.parte_id,
          productoId: fila.producto_id,
          desdeMes: comoMes(fila.desde),
          hastaMes: fila.hasta === null ? null : comoMes(fila.hasta),
          version: fila.version,
        };
  const porId = async (empresa: EmpresaId, id: string) =>
    leer(await consulta(empresa, id).executeTakeFirst());

  return {
    async cuota(empresa, cuotaId) {
      const f = await db
        .selectFrom("cuota_de_abono as q")
        .innerJoin("abono as a", (j) =>
          j.onRef("a.id", "=", "q.abono_id").onRef("a.empresa_id", "=", "q.empresa_id"),
        )
        .select([
          "q.id",
          "q.abono_id",
          "q.sucursal_id",
          "a.producto_id",
          "q.importe",
          sql<string>`q.mes::text`.as("mes"),
          sql<string | null>`a.hasta_mes::text`.as("hasta"),
        ])
        .where("q.empresa_id", "=", empresa)
        .where("q.id", "=", cuotaId)
        .executeTakeFirst();
      if (f === undefined) return null;
      const cobros = await db
        .selectFrom("cobro_de_cuota")
        .select(["ticket_id", "anulado_en"])
        .where("empresa_id", "=", empresa)
        .where("cuota_id", "=", cuotaId)
        .execute();
      return {
        id: f.id,
        abonoId: f.abono_id,
        sucursalId: f.sucursal_id,
        productoId: f.producto_id,
        mes: comoMes(f.mes),
        hastaMes: f.hasta === null ? null : comoMes(f.hasta),
        importe: f.importe,
        ticketVigente: cobros.find((c) => c.anulado_en === null)?.ticket_id ?? null,
        anulados: cobros.filter((c) => c.anulado_en !== null).length,
      };
    },
    async insertarCobro(empresa, c) {
      await db
        .insertInto("cobro_de_cuota")
        .values({
          empresa_id: empresa,
          cuota_id: c.cuotaId,
          ticket_id: c.ticketId,
          cobrado_por: c.persona,
          cobrado_en: c.ahora,
        })
        .execute();
    },
    async anularCobroDeTicket(empresa, a) {
      const fila = await db
        .updateTable("cobro_de_cuota")
        .set({ anulado_por: a.persona, anulado_en: a.ahora })
        .where("empresa_id", "=", empresa)
        .where("ticket_id", "=", a.ticketId)
        .where("anulado_en", "is", null)
        .returning(["id", "cuota_id"])
        .executeTakeFirst();
      return fila === undefined ? null : { cobroId: fila.id, cuotaId: fila.cuota_id };
    },
    porId,
    async bloquear(empresa, id) {
      return leer(await consulta(empresa, id).forUpdate().executeTakeFirst());
    },
    async insertar(empresa, n) {
      const r = await db
        .insertInto("abono")
        .values({
          id: n.id,
          empresa_id: empresa,
          sucursal_id: n.sucursalId,
          parte_id: n.parteId,
          producto_id: n.productoId,
          desde_mes: `${n.desdeMes}-01`,
          creado_por: n.creadoPor,
          dado_de_alta_en: n.ahora,
        })
        // Sin destino: cubre el id repetido y la exclusión de meses (0440), sin error crudo.
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
    },
    async darDeBaja(empresa, abono, baja) {
      const r = await db
        .updateTable("abono")
        .set({
          hasta_mes: `${baja.hastaMes}-01`,
          baja_por: baja.persona,
          baja_en: baja.ahora,
          version: abono.version + 1,
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", abono.id)
        .where("version", "=", abono.version)
        .executeTakeFirst();
      return r.numUpdatedRows === 1n ? porId(empresa, abono.id) : null;
    },
    async queCobran(empresa, sucursalId, mes) {
      const dia = `${mes}-01`;
      const filas = await db
        .selectFrom("abono as a")
        .leftJoin("cuota_de_abono as q", (j) =>
          j
            .onRef("q.abono_id", "=", "a.id")
            .onRef("q.empresa_id", "=", "a.empresa_id")
            .on("q.mes", "=", dia),
        )
        .select(["a.id", "a.producto_id", "q.id as cuota"])
        .where("a.empresa_id", "=", empresa)
        .where("a.sucursal_id", "=", sucursalId)
        .where("a.desde_mes", "<=", dia)
        .where((e) => e.or([e("a.hasta_mes", "is", null), e("a.hasta_mes", ">=", dia)]))
        .orderBy("a.id")
        .execute();
      return filas.map((f) => ({
        abonoId: f.id,
        productoId: f.producto_id,
        generada: f.cuota !== null,
      }));
    },
    async insertarCuota(empresa, q) {
      const fila = await db
        .insertInto("cuota_de_abono")
        .values({
          empresa_id: empresa,
          sucursal_id: q.sucursalId,
          abono_id: q.abonoId,
          mes: `${q.mes}-01`,
          importe: q.importe,
          generada_por: q.persona,
          generada_en: q.ahora,
        })
        .onConflict((c) => c.columns(["empresa_id", "abono_id", "mes"]).doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async ultimoMesCobrado(empresa, abonoId) {
      const fila = await db
        .selectFrom("cuota_de_abono as q")
        .innerJoin("cobro_de_cuota as c", (j) =>
          j.onRef("c.cuota_id", "=", "q.id").onRef("c.empresa_id", "=", "q.empresa_id"),
        )
        .select(sql<string | null>`max(q.mes)::text`.as("mes"))
        .where("q.empresa_id", "=", empresa)
        .where("q.abono_id", "=", abonoId)
        .where("c.anulado_en", "is", null)
        .executeTakeFirst();
      const mes = fila?.mes ?? null;
      return mes === null ? null : comoMes(mes);
    },
  };
}

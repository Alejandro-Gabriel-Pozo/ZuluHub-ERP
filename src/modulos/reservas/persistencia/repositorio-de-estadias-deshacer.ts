import { sql, type Kysely, type UpdateObject } from "kysely";
import type { ReservasDb } from "./esquema";
import type { AccionDeshacible, RepositorioDeEstadiasDeshacer } from "./tipos-de-estadias-deshacer";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deshacer la entrada, la salida, el «no vino» y la cancelación (0315). */
export function crearRepositorioDeEstadiasDeshacer(
  db: Kysely<ReservasDb>,
): RepositorioDeEstadiasDeshacer {
  const noches = (empresa: string, estadiaId: string) =>
    db
      .selectFrom("ocupacion_de_agenda")
      .select([
        "recurso_id",
        sql<string>`lower(noches)::text`.as("desde"),
        sql<string>`upper(noches)::text`.as("hasta"),
        "bajo_bloqueo_id",
      ])
      .where("empresa_id", "=", empresa)
      .where("estadia_id", "=", estadiaId)
      .orderBy(sql`lower(noches)`);
  const aTramo = (f: {
    recurso_id: string;
    desde: string;
    hasta: string;
    bajo_bloqueo_id: string | null;
  }) => ({
    habitacionId: f.recurso_id,
    desde: f.desde,
    hasta: f.hasta,
    bajoBloqueoId: f.bajo_bloqueo_id,
  });
  return {
    async accionHecha(empresa, estadiaId) {
      if (!ES_UUID.test(estadiaId)) return null;
      const f = await db
        .selectFrom("estadia")
        .select([
          "estado",
          "entrada_registrada_por",
          "entrada_registrada_en",
          "salida_registrada_por",
          "salida_registrada_en",
          "no_show_por",
          "no_show_en",
          "cancelada_por",
          "cancelada_en",
          "motivo_de_cancelacion",
          "anonimizada_en",
        ])
        .where("empresa_id", "=", empresa)
        .where("id", "=", estadiaId)
        .executeTakeFirst();
      if (f === undefined) return null;
      const porEstado: Partial<
        Record<string, readonly [AccionDeshacible, string | null, Date | null]>
      > = {
        EN_CASA: ["ENTRADA", f.entrada_registrada_por, f.entrada_registrada_en],
        FINALIZADA: ["SALIDA", f.salida_registrada_por, f.salida_registrada_en],
        NO_SHOW: ["NO_SHOW", f.no_show_por, f.no_show_en],
        CANCELADA: ["CANCELACION", f.cancelada_por, f.cancelada_en],
      };
      const hecha = porEstado[f.estado];
      if (hecha === undefined) return null;
      const [accion, hechaPor, hechaEn] = hecha;
      // La base exige las dos columnas en su estado (`estadia_estado_columnas_ck`).
      if (hechaPor === null || hechaEn === null) throw new Error("un estado sin quién ni cuándo");
      return {
        accion,
        hechaPor,
        hechaEn,
        motivoDeCancelacion: f.motivo_de_cancelacion,
        anonimizada: f.anonimizada_en !== null,
      };
    },
    async deshacerPorId(empresa, id) {
      const f = await db
        .selectFrom("deshacer_de_estadia")
        .select(["estadia_id", "huella"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined ? null : { estadiaId: f.estadia_id, huella: f.huella };
    },
    async anotarDeshacer(empresa, alta) {
      const f = await db
        .insertInto("deshacer_de_estadia")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          estadia_id: alta.estadiaId,
          accion: alta.hecha.accion,
          accion_hecha_por: alta.hecha.hechaPor,
          accion_hecha_en: alta.hecha.hechaEn,
          motivo_anterior: alta.hecha.motivoDeCancelacion,
          salida_anterior: alta.salidaAnterior,
          recurso_anterior: alta.habitacionAnterior,
          motivo: alta.motivo,
          huella: alta.huella,
          hecho_por: alta.hechoPor,
          hecho_en: alta.hechoEn,
        })
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
    async nochesAlSalir(empresa, estadiaId, salidaEn) {
      const filas = await noches(empresa, estadiaId)
        .where((eb) =>
          eb.or([
            eb("vigente", "=", true),
            eb.and([
              eb("liberada_en", "=", salidaEn),
              eb("motivo_de_liberacion", "=", "SALIDA_ANTICIPADA"),
            ]),
          ]),
        )
        .execute();
      return filas.map(aTramo);
    },
    async nochesLiberadasEn(empresa, estadiaId, en) {
      const filas = await noches(empresa, estadiaId)
        .where("liberada_en", "=", en)
        .where("motivo_de_liberacion", "in", ["ESTADIA_CANCELADA", "NO_SHOW"])
        .execute();
      return filas.map(aTramo);
    },
    async trabasDeEntradaOSalida(empresa, estadiaId) {
      const r = await sql<{ factura: boolean; cobro: boolean }>`
        SELECT (EXISTS (SELECT 1 FROM facturacion_de_estadia f WHERE f.empresa_id = ${empresa} AND f.estadia_id = ${estadiaId}
                          AND facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id))
             OR EXISTS (SELECT 1 FROM factura_t_de_estadia t WHERE t.empresa_id = ${empresa} AND t.estadia_id = ${estadiaId}
                          AND factura_t_vigente(t.empresa_id, t.id))) AS factura,
          EXISTS (SELECT 1 FROM cobro_de_reserva c WHERE c.empresa_id = ${empresa} AND c.estadia_id = ${estadiaId} AND c.tipo = 'PAGO'
                    AND NOT EXISTS (SELECT 1 FROM anulacion_de_cobro_de_reserva a WHERE a.empresa_id = c.empresa_id AND a.cobro_id = c.id)) AS cobro
      `.execute(db);
      const fila = r.rows[0];
      // Sin respuesta se traba (cierra, no abre).
      return { facturaVigente: fila?.factura ?? true, cobroAlSalir: fila?.cobro ?? true };
    },
    async cargadoDesdeLaEntrada(empresa, estadiaId, entradaEn) {
      const r = await sql<{ consumos: boolean; cobros: boolean }>`
        SELECT EXISTS (SELECT 1 FROM cargo_de_folio WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND origen = 'CONSUMO'
                         AND anula_cargo_id IS NULL AND anulado_por_id IS NULL) AS consumos,
          EXISTS (SELECT 1 FROM cobro_de_reserva c WHERE c.empresa_id = ${empresa} AND c.estadia_id = ${estadiaId} AND c.cobrado_en >= ${entradaEn}
                    AND NOT EXISTS (SELECT 1 FROM anulacion_de_cobro_de_reserva a WHERE a.empresa_id = c.empresa_id AND a.cobro_id = c.id)) AS cobros
      `.execute(db);
      const fila = r.rows[0];
      // Sin respuesta se traba (cierra, no abre).
      return { consumos: fila?.consumos ?? true, cobros: fila?.cobros ?? true };
    },
    async hayBloqueoEn(empresa, habitacionId, desde, hasta) {
      const f = await db
        .selectFrom("ocupacion_de_agenda")
        .select("id")
        .where("empresa_id", "=", empresa)
        .where("recurso_id", "=", habitacionId)
        .where("vigente", "=", true)
        .where("bloqueo_id", "is not", null)
        .where(sql<boolean>`noches && daterange(${desde}::date, ${hasta}::date, '[)')`)
        .limit(1)
        .executeTakeFirst();
      return f !== undefined;
    },
    async huboMovimientosDesde(empresa, estadiaId, desde) {
      const r = await sql<{ hubo: boolean }>`
        SELECT EXISTS (SELECT 1 FROM cargo_de_folio WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND cargado_en >= ${desde})
          OR EXISTS (SELECT 1 FROM cobro_de_reserva WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND cobrado_en >= ${desde})
          OR EXISTS (SELECT 1 FROM devolucion_de_cobro_de_reserva WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND devuelto_en >= ${desde})
          OR EXISTS (SELECT 1 FROM facturacion_de_estadia WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND hecha_en >= ${desde})
          OR EXISTS (SELECT 1 FROM factura_t_de_estadia WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND hecha_en >= ${desde})
          OR EXISTS (SELECT 1 FROM factura_de_sena WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND hecha_en >= ${desde})
          -- El pacto del mismo instante es el de la propia acción (anular o marcar las noches).
          OR EXISTS (SELECT 1 FROM pacto_de_precio WHERE empresa_id = ${empresa} AND estadia_id = ${estadiaId} AND hecho_en > ${desde}) AS hubo
      `.execute(db);
      return r.rows[0]?.hubo ?? true;
    },
    async volverAtras(empresa, estadiaId, hecha, salida) {
      const cambios: Record<
        typeof hecha.accion,
        [
          desde: "EN_CASA" | "FINALIZADA" | "NO_SHOW" | "CANCELADA",
          UpdateObject<ReservasDb, "estadia", "estadia">,
        ]
      > = {
        ENTRADA: [
          "EN_CASA",
          { estado: "CONFIRMADA", entrada_registrada_por: null, entrada_registrada_en: null },
        ],
        SALIDA: [
          "FINALIZADA",
          {
            estado: "EN_CASA",
            salida_registrada_por: null,
            salida_registrada_en: null,
            ...(salida === null ? {} : { salida: salida.salida, recurso_id: salida.habitacionId }),
          },
        ],
        NO_SHOW: ["NO_SHOW", { estado: "CONFIRMADA", no_show_por: null, no_show_en: null }],
        CANCELACION: [
          "CANCELADA",
          {
            estado: "CONFIRMADA",
            cancelada_por: null,
            cancelada_en: null,
            motivo_de_cancelacion: null,
          },
        ],
      };
      const [desde, cambio] = cambios[hecha.accion];
      const f = await db
        .updateTable("estadia")
        .set(cambio)
        .where("empresa_id", "=", empresa)
        .where("id", "=", estadiaId)
        .where("estado", "=", desde)
        .returning("id")
        .executeTakeFirst();
      return f !== undefined;
    },
  };
}

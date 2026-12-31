import { sql, type Kysely } from "kysely";
import {
  personaId,
  sucursalId,
  type EmpresaId,
  type PersonaId,
  type SucursalId,
} from "../../../primitivas/identificadores/marca";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { esUuid } from "../dominio/identificadores";
import type { VentasDb } from "./esquema";

/** Un servicio de una sucursal tal como está guardado (0119). `fechaNegocio` es la de la jornada al abrirse y no cambia. */
export type Servicio = Readonly<{
  id: string;
  sucursalId: SucursalId;
  fechaNegocio: FechaCivil;
  numero: number;
  estado: "ABIERTO" | "CERRADO";
  abiertoEn: Date;
  abiertoPor: PersonaId;
  cerradoEn: Date | null;
  cerradoPor: PersonaId | null;
  version: number;
}>;

export type AltaDeServicio = Readonly<{
  id: string;
  sucursalId: SucursalId;
  fechaNegocio: FechaCivil;
  numero: number;
  abiertoPor: PersonaId;
  abiertoEn: Date;
}>;

/** Dónde se quedó la lista de servicios: el último que se vio. */
export type CursorDeServicios = Readonly<{ abiertoEn: string; id: string }>;
/** Dónde se quedó la lista de tickets del servicio: el último que se vio. */
export type CursorDeTicketsDelServicio = Readonly<{ emitidoEn: string; id: string }>;

/** Un ticket de un servicio, con lo que muestra el detalle. */
export type TicketDelServicio = Readonly<{
  ticketId: string;
  numero: number;
  estado: string;
  /** El total del ejemplar vigente (0 si el ticket está anulado). */
  totalVigente: string;
  /** Lo cobrado de verdad: la suma de las aplicaciones de cobro de su cobranza. */
  totalCobrado: string;
  emitidoEn: Date;
  /** La estadía a la que se cargó, si se cargó a una habitación. */
  cargadoAEstadiaId: string | null;
}>;

/** Una cuenta con ancla (una mesa, una parte de una mesa dividida) todavía ABIERTA: lo que impide cerrar el servicio. */
export type CuentaConAnclaAbierta = Readonly<{
  cuentaId: string;
  anclaTipo: string;
  anclaId: string;
  etiqueta: string | null;
}>;

/** Cómo se lee el servicio abierto: `COMPARTIR` (`FOR SHARE`: quien abre una mesa) o `EXCLUSIVO` (`FOR UPDATE`: quien lo cierra). */
export type ModoDeLectura = "VER" | "COMPARTIR" | "EXCLUSIVO";

/**
 * Persistencia del servicio de la sucursal (0119). Todo corre dentro de la transacción del caso de uso, filtra SIEMPRE por la empresa (y la RLS lo repite)
 * y no usa caché. Un id que no es un uuid no puede ser el de nada: devuelve «no existe» sin tocar la base.
 */
export interface RepositorioDeServicios {
  obtener(empresa: EmpresaId, id: string): Promise<Servicio | null>;
  /**
   * El servicio ABIERTO de la sucursal, si hay (a lo sumo uno: la única parcial de la base). Con `COMPARTIR` o `EXCLUSIVO` toma el bloqueo de la fila hasta el fin de la transacción:
   * es lo que ordena «abrir una mesa» contra «cerrar el servicio».
   */
  abiertoDeLaSucursal(
    empresa: EmpresaId,
    sucursal: SucursalId,
    modo: ModoDeLectura,
  ): Promise<Servicio | null>;
  /** El siguiente número de servicio de la jornada (1 si es el primero). */
  siguienteNumero(
    empresa: EmpresaId,
    sucursal: SucursalId,
    fechaNegocio: FechaCivil,
  ): Promise<number>;
  /** Inserta el servicio ABIERTO. Una única de la base (un abierto por sucursal, número repetido) sale como el error de unicidad que el caso de uso traduce. */
  insertar(empresa: EmpresaId, alta: AltaDeServicio): Promise<void>;
  /** `UPDATE … WHERE estado = 'ABIERTO'`: `true` si lo cerró, `false` si ya estaba cerrado (o no existe). */
  cerrar(empresa: EmpresaId, id: string, persona: PersonaId, ahora: Date): Promise<boolean>;
  /**
   * Los servicios de la sucursal, el más reciente primero, hasta `limite` (paginados por cursor: `despuesDe` es el último que se vio). El orden es `(abierto_en, id)` descendente, que no
   * cambia aunque se abran servicios nuevos mientras se pagina.
   */
  listar(
    empresa: EmpresaId,
    sucursal: SucursalId,
    despuesDe: CursorDeServicios | null,
    limite: number,
  ): Promise<readonly Servicio[]>;
  /** Los tickets de un servicio, el más reciente primero, hasta `limite` (por cursor `(emitido_en, id)`). */
  ticketsDelServicio(
    empresa: EmpresaId,
    servicioId: string,
    despuesDe: CursorDeTicketsDelServicio | null,
    limite: number,
  ): Promise<readonly TicketDelServicio[]>;
  /**
   * El total cobrado del servicio: la suma de lo cobrado de los tickets que NO están anulados. NO descuenta devoluciones (dueño, 30/11/2026): una devolución es un movimiento de dinero aparte.
   * Cada importe es un decimal exacto (`numeric`); la suma sale de la base y viaja como texto.
   */
  totalCobrado(empresa: EmpresaId, servicioId: string): Promise<string>;
  /** Las cuentas ABIERTAS con ancla de la sucursal, por orden de apertura (la lista de mesas que impide cerrar). */
  cuentasConAnclaAbiertas(
    empresa: EmpresaId,
    sucursal: SucursalId,
  ): Promise<readonly CuentaConAnclaAbierta[]>;
}

type FilaDeServicio = Readonly<{
  id: string;
  sucursal_id: string;
  fecha_negocio: string;
  numero: number;
  estado: string;
  abierto_en: Date;
  abierto_por: string;
  cerrado_en: Date | null;
  cerrado_por: string | null;
  version: number;
}>;

function aServicio(f: FilaDeServicio): Servicio {
  return {
    id: f.id,
    sucursalId: sucursalId(f.sucursal_id),
    fechaNegocio: f.fecha_negocio as FechaCivil,
    numero: f.numero,
    estado: f.estado === "CERRADO" ? "CERRADO" : "ABIERTO",
    abiertoEn: f.abierto_en,
    abiertoPor: personaId(f.abierto_por),
    cerradoEn: f.cerrado_en,
    cerradoPor: f.cerrado_por === null ? null : personaId(f.cerrado_por),
    version: f.version,
  };
}

export function crearRepositorioDeServicios(db: Kysely<VentasDb>): RepositorioDeServicios {
  const seleccionar = () =>
    db
      .selectFrom("servicio_de_sucursal")
      .select([
        "id",
        "sucursal_id",
        sql<string>`fecha_negocio::text`.as("fecha_negocio"),
        "numero",
        "estado",
        "abierto_en",
        "abierto_por",
        "cerrado_en",
        "cerrado_por",
        "version",
      ]);
  return {
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await seleccionar()
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aServicio(fila);
    },

    async abiertoDeLaSucursal(empresa, sucursal, modo) {
      const consulta = seleccionar()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("estado", "=", "ABIERTO");
      const fila = await (
        modo === "VER"
          ? consulta
          : modo === "COMPARTIR"
            ? consulta.forShare()
            : consulta.forUpdate()
      ).executeTakeFirst();
      return fila === undefined ? null : aServicio(fila);
    },

    async siguienteNumero(empresa, sucursal, fechaNegocio) {
      const fila = await db
        .selectFrom("servicio_de_sucursal")
        .select(sql<number>`coalesce(max(numero), 0)::int`.as("ultimo"))
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where(sql<boolean>`fecha_negocio = ${fechaNegocio}::date`)
        .executeTakeFirstOrThrow();
      return fila.ultimo + 1;
    },

    async insertar(empresa, alta) {
      await db
        .insertInto("servicio_de_sucursal")
        .values({
          id: alta.id,
          empresa_id: empresa,
          sucursal_id: alta.sucursalId,
          fecha_negocio: alta.fechaNegocio,
          numero: alta.numero,
          abierto_en: alta.abiertoEn,
          abierto_por: alta.abiertoPor,
        })
        .execute();
    },

    async cerrar(empresa, id, persona, ahora) {
      const fila = await db
        .updateTable("servicio_de_sucursal")
        .set({ estado: "CERRADO", cerrado_en: ahora, cerrado_por: persona })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("estado", "=", "ABIERTO")
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },

    async listar(empresa, sucursal, despuesDe, limite) {
      let consulta = seleccionar()
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal);
      if (despuesDe !== null) {
        consulta = consulta.where(
          sql<boolean>`(abierto_en, id) < (${despuesDe.abiertoEn}::timestamptz, ${despuesDe.id}::uuid)`,
        );
      }
      const filas = await consulta
        .orderBy("abierto_en", "desc")
        .orderBy("id", "desc")
        .limit(limite)
        .execute();
      return filas.map(aServicio);
    },

    async ticketsDelServicio(empresa, servicioId, despuesDe, limite) {
      if (!esUuid(servicioId)) return [];
      const filas = await sql<Record<string, unknown>>`
        select t.id, t.numero, t.estado, t.emitido_en, t.cargado_a_renglon_de_reserva_id,
               (case when t.estado = 'ANULADO' then 0::numeric(18,2) else ev.total end)::text as total_vigente,
               coalesce((select sum(a.importe) from aplicacion_de_cobro a where a.empresa_id = t.empresa_id and a.cobranza_id = c.id), 0::numeric(18,2))::text as total_cobrado
          from ticket t
          join ticket_ejemplar ev on ev.empresa_id = t.empresa_id and ev.ticket_id = t.id and ev.numero_de_ejemplar = t.ejemplar_vigente
          left join cobranza_de_ticket c on c.empresa_id = t.empresa_id and c.ticket_id = t.id
         where t.empresa_id = ${empresa} and t.servicio_id = ${servicioId}
           ${despuesDe === null ? sql`` : sql`and (t.emitido_en, t.id) < (${despuesDe.emitidoEn}::timestamptz, ${despuesDe.id}::uuid)`}
         order by t.emitido_en desc, t.id desc
         limit ${limite}`.execute(db);
      return filas.rows.map((f) => ({
        ticketId: String(f["id"]),
        numero: Number(f["numero"]),
        estado: String(f["estado"]),
        totalVigente: String(f["total_vigente"]),
        totalCobrado: String(f["total_cobrado"]),
        emitidoEn: f["emitido_en"] as Date,
        // La columna es `uuid`: el controlador la entrega como texto o `null`.
        cargadoAEstadiaId: f["cargado_a_renglon_de_reserva_id"] as string | null,
      }));
    },

    async totalCobrado(empresa, servicioId) {
      if (!esUuid(servicioId)) return "0.00";
      const fila = await sql<{ total: string }>`
        select coalesce(sum(a.importe), 0::numeric(18,2))::text as total
          from ticket t
          join cobranza_de_ticket c on c.empresa_id = t.empresa_id and c.ticket_id = t.id
          join aplicacion_de_cobro a on a.empresa_id = c.empresa_id and a.cobranza_id = c.id
         where t.empresa_id = ${empresa} and t.servicio_id = ${servicioId} and t.estado <> 'ANULADO'`.execute(
        db,
      );
      return fila.rows[0]?.total ?? "0.00";
    },

    async cuentasConAnclaAbiertas(empresa, sucursal) {
      const filas = await db
        .selectFrom("cuenta_consumo")
        .select(["id", "ancla_tipo", "ancla_id", "etiqueta"])
        .where("empresa_id", "=", empresa)
        .where("sucursal_id", "=", sucursal)
        .where("estado", "=", "ABIERTA")
        .where("ancla_tipo", "is not", null)
        .orderBy("abierta_en")
        .orderBy("id")
        .execute();
      return filas.flatMap((f) =>
        f.ancla_tipo === null || f.ancla_id === null
          ? []
          : [
              {
                cuentaId: f.id,
                anclaTipo: f.ancla_tipo,
                anclaId: f.ancla_id,
                etiqueta: f.etiqueta,
              },
            ],
      );
    },
  };
}

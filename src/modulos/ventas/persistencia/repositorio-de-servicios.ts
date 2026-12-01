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

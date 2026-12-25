import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { MotivoDeRechazoDelAdjunto, TipoRecibido } from "../dominio/adjunto-recibido";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type AdjuntoRecibidoNuevo = Readonly<{
  respuestaId: string;
  idExterno: string;
  nombre: string;
  incrustado: boolean;
}> &
  (
    | Readonly<{
        resultado: "GUARDADO";
        tipo: TipoRecibido;
        tamanoEnBytes: number;
        huella: string;
        clave: string;
      }>
    | Readonly<{ resultado: "RECHAZADO"; motivo: MotivoDeRechazoDelAdjunto }>
  );

export type AdjuntoRecibidoGuardado = Readonly<{
  id: string;
  respuestaId: string;
  nombre: string;
  incrustado: boolean;
  motivo: MotivoDeRechazoDelAdjunto | null;
  tipo: string | null;
  clave: string | null;
}>;

/** Los adjuntos de las respuestas por correo (0280): de solo inserción, idempotentes por el id del adjunto en el proveedor. Todo filtra por empresa. */
export interface RepositorioDeAdjuntosDeRespuesta {
  insertar(empresa: EmpresaId, alta: AdjuntoRecibidoNuevo): Promise<Readonly<{ creado: boolean }>>;
  idsExternosDe(empresa: EmpresaId, respuestaId: string): Promise<readonly string[]>;
  deLasRespuestas(
    empresa: EmpresaId,
    respuestas: readonly string[],
  ): Promise<readonly AdjuntoRecibidoGuardado[]>;
  obtener(empresa: EmpresaId, id: string): Promise<AdjuntoRecibidoGuardado | null>;
  estaRevisada(empresa: EmpresaId, respuestaId: string): Promise<boolean>;
  marcarRevisada(empresa: EmpresaId, respuestaId: string, cantidad: number): Promise<void>;
}

const COLUMNAS = [
  "id",
  "respuesta_id",
  "nombre",
  "incrustado",
  "motivo_de_rechazo",
  "tipo_de_contenido",
  "clave_del_objeto",
] as const;

type Fila = {
  id: string;
  respuesta_id: string;
  nombre: string;
  incrustado: boolean;
  motivo_de_rechazo: MotivoDeRechazoDelAdjunto | null;
  tipo_de_contenido: string | null;
  clave_del_objeto: string | null;
};

const aAdjunto = (f: Fila): AdjuntoRecibidoGuardado => ({
  id: f.id,
  respuestaId: f.respuesta_id,
  nombre: f.nombre,
  incrustado: f.incrustado,
  motivo: f.motivo_de_rechazo,
  tipo: f.tipo_de_contenido,
  clave: f.clave_del_objeto,
});

export function crearRepositorioDeAdjuntosDeRespuesta(
  db: Kysely<ComprasDb>,
): RepositorioDeAdjuntosDeRespuesta {
  return {
    async insertar(empresa, alta) {
      const guardado = alta.resultado === "GUARDADO" ? alta : null;
      const filas = await db
        .insertInto("adjunto_de_respuesta")
        .values({
          empresa_id: empresa,
          respuesta_id: alta.respuestaId,
          id_externo: alta.idExterno,
          nombre: alta.nombre,
          incrustado: alta.incrustado,
          resultado: alta.resultado,
          motivo_de_rechazo: alta.resultado === "RECHAZADO" ? alta.motivo : null,
          tipo_de_contenido: guardado?.tipo ?? null,
          tamano_en_bytes: guardado === null ? null : String(guardado.tamanoEnBytes),
          huella_sha256: guardado?.huella ?? null,
          clave_del_objeto: guardado?.clave ?? null,
        })
        .onConflict((c) => c.columns(["empresa_id", "respuesta_id", "id_externo"]).doNothing())
        .returning("id")
        .execute();
      return { creado: filas.length === 1 };
    },
    async idsExternosDe(empresa, respuestaId) {
      if (!esUuid(respuestaId)) return [];
      const filas = await db
        .selectFrom("adjunto_de_respuesta")
        .select("id_externo")
        .where("empresa_id", "=", empresa)
        .where("respuesta_id", "=", respuestaId)
        .execute();
      return filas.map((f) => f.id_externo);
    },
    async deLasRespuestas(empresa, respuestas) {
      if (respuestas.length === 0) return [];
      const filas = await db
        .selectFrom("adjunto_de_respuesta")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("respuesta_id", "in", [...respuestas])
        .orderBy("id")
        .execute();
      return filas.map(aAdjunto);
    },
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("adjunto_de_respuesta")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aAdjunto(fila);
    },
    async estaRevisada(empresa, respuestaId) {
      if (!esUuid(respuestaId)) return false;
      const fila = await db
        .selectFrom("revision_de_adjuntos")
        .select("respuesta_id")
        .where("empresa_id", "=", empresa)
        .where("respuesta_id", "=", respuestaId)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async marcarRevisada(empresa, respuestaId, cantidad) {
      await db
        .insertInto("revision_de_adjuntos")
        .values({ empresa_id: empresa, respuesta_id: respuestaId, cantidad })
        .onConflict((c) => c.columns(["empresa_id", "respuesta_id"]).doNothing())
        .execute();
    },
  };
}

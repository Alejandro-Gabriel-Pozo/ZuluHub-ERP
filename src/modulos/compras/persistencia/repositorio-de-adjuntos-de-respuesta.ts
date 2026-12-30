import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type {
  MotivoDeRechazoDelAdjunto,
  OrigenDeAdjunto,
  TipoRecibido,
} from "../dominio/adjunto-recibido";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type { MotivoDeRechazoDelAdjunto };

export type AdjuntoRecibidoNuevo = Readonly<{
  origen: OrigenDeAdjunto;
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
  /** El id de la respuesta o del correo sin pedido del que vino. */
  origenId: string;
  nombre: string;
  incrustado: boolean;
  motivo: MotivoDeRechazoDelAdjunto | null;
  tipo: string | null;
  clave: string | null;
}>;

/** Los adjuntos de las respuestas por correo (0280): de solo inserción, idempotentes por el id del adjunto en el proveedor. Todo filtra por empresa. */
export interface RepositorioDeAdjuntosDeRespuesta {
  insertar(empresa: EmpresaId, alta: AdjuntoRecibidoNuevo): Promise<Readonly<{ creado: boolean }>>;
  idsExternosDe(empresa: EmpresaId, origen: OrigenDeAdjunto): Promise<readonly string[]>;
  deLosOrigenes(
    empresa: EmpresaId,
    origenes: readonly string[],
  ): Promise<readonly AdjuntoRecibidoGuardado[]>;
  obtener(empresa: EmpresaId, id: string): Promise<AdjuntoRecibidoGuardado | null>;
  estaRevisada(empresa: EmpresaId, origen: OrigenDeAdjunto): Promise<boolean>;
  marcarRevisada(empresa: EmpresaId, origen: OrigenDeAdjunto, cantidad: number): Promise<void>;
}

const COLUMNAS = [
  "id",
  "respuesta_id",
  "correo_id",
  "nombre",
  "incrustado",
  "motivo_de_rechazo",
  "tipo_de_contenido",
  "clave_del_objeto",
] as const;

type Fila = {
  id: string;
  respuesta_id: string | null;
  correo_id: string | null;
  nombre: string;
  incrustado: boolean;
  motivo_de_rechazo: MotivoDeRechazoDelAdjunto | null;
  tipo_de_contenido: string | null;
  clave_del_objeto: string | null;
};

const aAdjunto = (f: Fila): AdjuntoRecibidoGuardado => ({
  id: f.id,
  origenId: (f.respuesta_id ?? f.correo_id) as string,
  nombre: f.nombre,
  incrustado: f.incrustado,
  motivo: f.motivo_de_rechazo,
  tipo: f.tipo_de_contenido,
  clave: f.clave_del_objeto,
});

const columnaDe = (origen: OrigenDeAdjunto): "respuesta_id" | "correo_id" =>
  origen.tipo === "RESPUESTA" ? "respuesta_id" : "correo_id";
const delOrigen = (origen: OrigenDeAdjunto) => ({
  respuesta_id: origen.tipo === "RESPUESTA" ? origen.id : null,
  correo_id: origen.tipo === "SIN_PEDIDO" ? origen.id : null,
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
          ...delOrigen(alta.origen),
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
        // La única es sobre (empresa, origen, adjunto): un índice sobre una expresión, sin destino nombrable.
        .onConflict((c) => c.doNothing())
        .returning("id")
        .execute();
      return { creado: filas.length === 1 };
    },
    async idsExternosDe(empresa, origen) {
      if (!esUuid(origen.id)) return [];
      const filas = await db
        .selectFrom("adjunto_de_respuesta")
        .select("id_externo")
        .where("empresa_id", "=", empresa)
        .where(columnaDe(origen), "=", origen.id)
        .execute();
      return filas.map((f) => f.id_externo);
    },
    async deLosOrigenes(empresa, origenes) {
      if (origenes.length === 0) return [];
      const filas = await db
        .selectFrom("adjunto_de_respuesta")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where((eb) =>
          eb.or([eb("respuesta_id", "in", [...origenes]), eb("correo_id", "in", [...origenes])]),
        )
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
    async estaRevisada(empresa, origen) {
      if (!esUuid(origen.id)) return false;
      const fila = await db
        .selectFrom("revision_de_adjuntos")
        .select("cantidad")
        .where("empresa_id", "=", empresa)
        .where(columnaDe(origen), "=", origen.id)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async marcarRevisada(empresa, origen, cantidad) {
      await db
        .insertInto("revision_de_adjuntos")
        .values({ empresa_id: empresa, ...delOrigen(origen), cantidad })
        .onConflict((c) => c.doNothing())
        .execute();
    },
  };
}

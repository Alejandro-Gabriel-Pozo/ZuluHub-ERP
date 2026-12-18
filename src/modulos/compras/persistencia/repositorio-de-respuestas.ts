import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import type { AutenticidadDeRespuesta } from "../dominio/autenticidad-de-respuesta";
import { esUuid } from "./filas";

export type EstadoDeRespuesta = "ASIGNADA" | "SIN_ASIGNAR";

export type RespuestaGuardada = Readonly<{
  id: string;
  pedidoId: string;
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  estado: EstadoDeRespuesta;
  autenticidad: AutenticidadDeRespuesta;
  recibidaEn: Date;
}>;

export type RespuestaNueva = Readonly<{
  pedidoId: string;
  /** El `email_id` de Resend (la clave de idempotencia). */
  mensajeExterno: string;
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  estado: EstadoDeRespuesta;
  /** La verificación DMARC del correo (solo etiqueta; 0208). Sin dato: DESCONOCIDA. */
  autenticidad?: AutenticidadDeRespuesta;
  recibidaEn: Date;
}>;

/**
 * Las respuestas por correo a un pedido de pago (0206): de solo inserción. Todo filtra por empresa. El mismo correo repetido (`mensaje_externo` de esa empresa) NO duplica ni falla: `INSERT … ON CONFLICT DO NOTHING` (el que llega segundo, aun a la vez, no
 * inserta nada y `insertar` devuelve `creada: false`). El estado lo exige la base: ASIGNADA solo si el remitente es el destinatario del pedido; este repositorio lo calcula igual (una sola cuenta, en el caso de uso) y un valor distinto lo rechaza el disparador.
 */
export interface RepositorioDeRespuestas {
  insertar(empresa: EmpresaId, alta: RespuestaNueva): Promise<Readonly<{ creada: boolean }>>;
  /** Las respuestas recibidas desde `desde`, de la más nueva a la más vieja (hasta `limite`). */
  recibidasDesde(
    empresa: EmpresaId,
    desde: Date,
    limite: number,
  ): Promise<readonly RespuestaGuardada[]>;
  /** Las de un pedido, de la más nueva a la más vieja. */
  delPedido(empresa: EmpresaId, pedidoId: string): Promise<readonly RespuestaGuardada[]>;
}

const COLUMNAS = [
  "id",
  "pedido_id",
  "remitente",
  "asunto",
  "cuerpo",
  "estado",
  "autenticidad",
  "recibida_en",
] as const;

type Fila = {
  id: string;
  pedido_id: string;
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  estado: EstadoDeRespuesta;
  autenticidad: AutenticidadDeRespuesta;
  recibida_en: Date;
};

const aRespuesta = (f: Fila): RespuestaGuardada => ({
  id: f.id,
  pedidoId: f.pedido_id,
  remitente: f.remitente,
  asunto: f.asunto,
  cuerpo: f.cuerpo,
  estado: f.estado,
  autenticidad: f.autenticidad,
  recibidaEn: f.recibida_en,
});

export function crearRepositorioDeRespuestas(db: Kysely<ComprasDb>): RepositorioDeRespuestas {
  return {
    async insertar(empresa, alta) {
      const filas = await db
        .insertInto("respuesta_de_pedido")
        .values({
          empresa_id: empresa,
          pedido_id: alta.pedidoId,
          mensaje_externo: alta.mensajeExterno,
          remitente: alta.remitente,
          asunto: alta.asunto,
          cuerpo: alta.cuerpo,
          estado: alta.estado,
          autenticidad: alta.autenticidad ?? "DESCONOCIDA",
          recibida_en: alta.recibidaEn,
        })
        .onConflict((c) => c.columns(["empresa_id", "mensaje_externo"]).doNothing())
        .returning("id")
        .execute();
      return { creada: filas.length === 1 };
    },
    async recibidasDesde(empresa, desde, limite) {
      const filas = await db
        .selectFrom("respuesta_de_pedido")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("recibida_en", ">=", desde)
        .orderBy("recibida_en", "desc")
        .orderBy("id", "desc")
        .limit(limite)
        .execute();
      return filas.map(aRespuesta);
    },
    async delPedido(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return [];
      const filas = await db
        .selectFrom("respuesta_de_pedido")
        .select(COLUMNAS)
        .where("empresa_id", "=", empresa)
        .where("pedido_id", "=", pedidoId)
        .orderBy("recibida_en", "desc")
        .orderBy("id", "desc")
        .execute();
      return filas.map(aRespuesta);
    },
  };
}

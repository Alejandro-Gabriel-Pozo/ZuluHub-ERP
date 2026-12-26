import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { AutenticidadDeRespuesta } from "../dominio/autenticidad-de-respuesta";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type CorreoSinPedido = Readonly<{
  id: string;
  remitente: string;
  asunto: string | null;
  cuerpo: string | null;
  autenticidad: AutenticidadDeRespuesta;
  recibidaEn: Date;
}>;

export type CorreoSinPedidoNuevo = Readonly<
  Omit<CorreoSinPedido, "id"> & { mensajeExterno: string }
>;

/** El correo que llegó sin dirección de pedido (0280): solo inserción, todo por empresa, el mismo correo repetido es la misma fila. */
export interface RepositorioDeCorreosSinPedido {
  insertar(
    empresa: EmpresaId,
    alta: CorreoSinPedidoNuevo,
  ): Promise<Readonly<{ creado: boolean; id: string | null }>>;
  mensajeExternoDe(empresa: EmpresaId, id: string): Promise<string | null>;
  sinRevisar(empresa: EmpresaId, desde: Date, limite: number): Promise<readonly string[]>;
  recibidosDesde(
    empresa: EmpresaId,
    desde: Date,
    limite: number,
  ): Promise<readonly CorreoSinPedido[]>;
}

export function crearRepositorioDeCorreosSinPedido(
  db: Kysely<ComprasDb>,
): RepositorioDeCorreosSinPedido {
  return {
    async insertar(empresa, alta) {
      const filas = await db
        .insertInto("correo_sin_pedido")
        .values({
          empresa_id: empresa,
          mensaje_externo: alta.mensajeExterno,
          remitente: alta.remitente,
          asunto: alta.asunto,
          cuerpo: alta.cuerpo,
          autenticidad: alta.autenticidad,
          recibida_en: alta.recibidaEn,
        })
        .onConflict((c) => c.columns(["empresa_id", "mensaje_externo"]).doNothing())
        .returning("id")
        .execute();
      return { creado: filas.length === 1, id: filas[0]?.id ?? null };
    },
    async mensajeExternoDe(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("correo_sin_pedido")
        .select("mensaje_externo")
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return fila?.mensaje_externo ?? null;
    },
    async sinRevisar(empresa, desde, limite) {
      const filas = await db
        .selectFrom("correo_sin_pedido as r")
        .select("r.id")
        .where("r.empresa_id", "=", empresa)
        .where("r.recibida_en", ">=", desde)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("revision_de_adjuntos as v")
                .select("v.cantidad")
                .where("v.empresa_id", "=", empresa)
                .whereRef("v.correo_id", "=", "r.id"),
            ),
          ),
        )
        .orderBy("r.recibida_en")
        .orderBy("r.id")
        .limit(limite)
        .execute();
      return filas.map((f) => f.id);
    },
    async recibidosDesde(empresa, desde, limite) {
      const filas = await db
        .selectFrom("correo_sin_pedido")
        .select(["id", "remitente", "asunto", "cuerpo", "autenticidad", "recibida_en"])
        .where("empresa_id", "=", empresa)
        .where("recibida_en", ">=", desde)
        .orderBy("recibida_en", "desc")
        .orderBy("id", "desc")
        .limit(limite)
        .execute();
      return filas.map((f) => ({
        id: f.id,
        remitente: f.remitente,
        asunto: f.asunto,
        cuerpo: f.cuerpo,
        autenticidad: f.autenticidad,
        recibidaEn: f.recibida_en,
      }));
    },
  };
}

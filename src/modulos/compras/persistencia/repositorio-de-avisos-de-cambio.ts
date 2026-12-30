import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { TipoDeCambio } from "../dominio/aviso-de-cambio";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type ResultadoDeUnAviso = "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";

export type AvisoNuevo = Readonly<{
  pedidoId: string;
  comprobanteId: string;
  tipo: TipoDeCambio;
  firma: string;
  importe: string;
  nuevo: string;
  total: string;
  /** Administración ya había respondido con un archivo: además del mail queda la alerta. */
  conRespuesta: boolean;
}>;

export type AvisoGuardado = AvisoNuevo &
  Readonly<{ id: string; registradoEn: Date; envios: readonly ResultadoDeUnAviso[] }>;

/** Los avisos de factura cambiada (0281), de solo inserción y uno por cambio. Todo filtra por empresa. */
export interface RepositorioDeAvisosDeCambio {
  /** El id del aviso creado, o `null` si ese cambio ya estaba avisado. */
  crear(empresa: EmpresaId, aviso: AvisoNuevo): Promise<string | null>;
  porId(empresa: EmpresaId, id: string): Promise<AvisoGuardado | null>;
  delPedido(empresa: EmpresaId, pedidoId: string): Promise<readonly AvisoGuardado[]>;
  anotarEnvio(empresa: EmpresaId, avisoId: string, resultado: ResultadoDeUnAviso): Promise<void>;
  /** ¿Algún correo de respuesta de ese pedido trajo un archivo guardado? */
  hayArchivoDeRespuesta(empresa: EmpresaId, pedidoId: string): Promise<boolean>;
  /** Los pedidos originales sin anular que ya salieron, desde esa fecha. */
  pedidosEnviadosDesde(empresa: EmpresaId, desde: Date, limite: number): Promise<readonly string[]>;
}

export function crearRepositorioDeAvisosDeCambio(
  db: Kysely<ComprasDb>,
): RepositorioDeAvisosDeCambio {
  const leer = async (empresa: EmpresaId, columna: "a.id" | "a.pedido_id", valor: string) => {
    if (!esUuid(valor)) return [];
    const filas = await db
      .selectFrom("aviso_de_cambio as a")
      .leftJoin("envio_de_aviso as e", (unir) =>
        unir.onRef("e.aviso_id", "=", "a.id").onRef("e.empresa_id", "=", "a.empresa_id"),
      )
      .select([
        "a.id as id",
        "a.pedido_id as pedido_id",
        "a.comprobante_id as comprobante_id",
        "a.tipo as tipo",
        "a.firma as firma",
        "a.importe as importe",
        "a.nuevo as nuevo",
        "a.total as total",
        "a.con_respuesta as con_respuesta",
        "a.registrado_en as registrado_en",
        "e.resultado as resultado",
      ])
      .where("a.empresa_id", "=", empresa)
      .where(columna, "=", valor)
      .orderBy("a.registrado_en")
      .orderBy("a.id")
      .orderBy("e.intento")
      .execute();
    const avisos = new Map<string, AvisoGuardado & { envios: ResultadoDeUnAviso[] }>();
    for (const f of filas) {
      const aviso = avisos.get(f.id) ?? {
        id: f.id,
        pedidoId: f.pedido_id,
        comprobanteId: f.comprobante_id,
        tipo: f.tipo,
        firma: f.firma,
        importe: f.importe,
        nuevo: f.nuevo,
        total: f.total,
        conRespuesta: f.con_respuesta,
        registradoEn: f.registrado_en,
        envios: [],
      };
      if (f.resultado !== null) aviso.envios.push(f.resultado);
      avisos.set(f.id, aviso);
    }
    return [...avisos.values()];
  };
  return {
    async crear(empresa, aviso) {
      const fila = await db
        .insertInto("aviso_de_cambio")
        .values({
          empresa_id: empresa,
          pedido_id: aviso.pedidoId,
          comprobante_id: aviso.comprobanteId,
          tipo: aviso.tipo,
          firma: aviso.firma,
          importe: aviso.importe,
          nuevo: aviso.nuevo,
          total: aviso.total,
          con_respuesta: aviso.conRespuesta,
        })
        .onConflict((c) =>
          c.columns(["empresa_id", "pedido_id", "comprobante_id", "firma"]).doNothing(),
        )
        .returning("id")
        .executeTakeFirst();
      return fila?.id ?? null;
    },
    async porId(empresa, id) {
      return (await leer(empresa, "a.id", id))[0] ?? null;
    },
    async delPedido(empresa, pedidoId) {
      return leer(empresa, "a.pedido_id", pedidoId);
    },
    async anotarEnvio(empresa, avisoId, resultado) {
      const previos = await db
        .selectFrom("envio_de_aviso as e")
        .select((eb) => eb.fn.max("e.intento").as("maximo"))
        .where("e.empresa_id", "=", empresa)
        .where("e.aviso_id", "=", avisoId)
        .executeTakeFirst();
      await db
        .insertInto("envio_de_aviso")
        .values({
          empresa_id: empresa,
          aviso_id: avisoId,
          intento: Number(previos?.maximo ?? 0) + 1,
          resultado,
        })
        .execute();
    },
    async hayArchivoDeRespuesta(empresa, pedidoId) {
      if (!esUuid(pedidoId)) return false;
      const fila = await db
        .selectFrom("adjunto_de_respuesta as a")
        .innerJoin("respuesta_de_pedido as r", (unir) =>
          unir.onRef("r.id", "=", "a.respuesta_id").onRef("r.empresa_id", "=", "a.empresa_id"),
        )
        .select("a.id as id")
        .where("a.empresa_id", "=", empresa)
        .where("r.pedido_id", "=", pedidoId)
        .where("a.resultado", "=", "GUARDADO")
        .where("a.incrustado", "=", false)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async pedidosEnviadosDesde(empresa, desde, limite) {
      const filas = await db
        .selectFrom("pedido_de_pago as p")
        .select("p.id as id")
        .where("p.empresa_id", "=", empresa)
        .where("p.anula_a", "is", null)
        .where("p.registrado_en", ">=", desde)
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom("envio_de_pedido as e")
              .select("e.id")
              .whereRef("e.empresa_id", "=", "p.empresa_id")
              .whereRef("e.pedido_id", "=", "p.id")
              .where("e.resultado", "=", "ENVIADO"),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("pedido_de_pago as x")
                .select("x.id")
                .whereRef("x.empresa_id", "=", "p.empresa_id")
                .whereRef("x.anula_a", "=", "p.id"),
            ),
          ),
        )
        .orderBy("p.registrado_en", "desc")
        .limit(limite)
        .execute();
      return filas.map((f) => f.id);
    },
  };
}

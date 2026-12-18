import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type PedidoDeLaFactura = Readonly<{
  pedidoId: string;
  numero: number;
  registradoPor: string;
  registradoEn: Date;
  /** Quién y cuándo lo anuló (la fila espejo), o `null` si sigue vigente. */
  anuladoPor: string | null;
  anuladoEn: Date | null;
  envios: readonly Readonly<{
    intento: number;
    resultado: "ENVIADO" | "FALLO_DEFINITIVO" | "FALLO_REINTENTABLE";
    registradoEn: Date;
  }>[];
}>;

export type ActoDeConciliacion = Readonly<{
  id: string;
  acto: "CONCILIACION" | "ANULACION";
  registradoPor: string;
  registradoEn: Date;
}>;

/**
 * Lecturas para el rastro de una factura (solo lectura): sus pedidos de pago (con quién los anuló y los intentos de correo de cada uno) y quién y cuándo hizo cada conciliación. El resto del rastro (pago, correcciones, la
 * factura misma) sale de los repositorios que ya existen. Todo filtra por empresa.
 */
export interface RepositorioDeRastro {
  pedidosDeLaFactura(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<readonly PedidoDeLaFactura[]>;
  actosDeConciliacionDe(
    empresa: EmpresaId,
    comprobanteId: string,
  ): Promise<readonly ActoDeConciliacion[]>;
}

export function crearRepositorioDeRastro(db: Kysely<ComprasDb>): RepositorioDeRastro {
  return {
    async pedidosDeLaFactura(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return [];
      const filas = await db
        .selectFrom("pedido_de_pago_factura as l")
        .innerJoin("pedido_de_pago as p", (unir) =>
          unir.onRef("p.id", "=", "l.pedido_id").onRef("p.empresa_id", "=", "l.empresa_id"),
        )
        .leftJoin("pedido_de_pago as e", (unir) =>
          unir.onRef("e.anula_a", "=", "p.id").onRef("e.empresa_id", "=", "p.empresa_id"),
        )
        .select([
          "p.id as id",
          "p.numero as numero",
          "p.registrado_por as registrado_por",
          "p.registrado_en as registrado_en",
          "e.registrado_por as anulado_por",
          "e.registrado_en as anulado_en",
        ])
        .where("l.empresa_id", "=", empresa)
        .where("l.comprobante_id", "=", comprobanteId)
        .where("p.anula_a", "is", null)
        .orderBy("p.registrado_en")
        .orderBy("p.id")
        .execute();
      const resultado: PedidoDeLaFactura[] = [];
      for (const f of filas) {
        const envios = await db
          .selectFrom("envio_de_pedido as v")
          .select([
            "v.intento as intento",
            "v.resultado as resultado",
            "v.registrado_en as registrado_en",
          ])
          .where("v.empresa_id", "=", empresa)
          .where("v.pedido_id", "=", f.id)
          .orderBy("v.intento")
          .execute();
        resultado.push({
          pedidoId: f.id,
          numero: Number(f.numero ?? 0),
          registradoPor: f.registrado_por,
          registradoEn: f.registrado_en,
          anuladoPor: f.anulado_por,
          anuladoEn: f.anulado_en,
          envios: envios.map((v) => ({
            intento: v.intento,
            resultado: v.resultado,
            registradoEn: v.registrado_en,
          })),
        });
      }
      return resultado;
    },
    async actosDeConciliacionDe(empresa, comprobanteId) {
      if (!esUuid(comprobanteId)) return [];
      const filas = await db
        .selectFrom("conciliacion as c")
        .select([
          "c.id as id",
          "c.acto as acto",
          "c.registrado_por as registrado_por",
          "c.registrado_en as registrado_en",
        ])
        .where("c.empresa_id", "=", empresa)
        .where("c.comprobante_id", "=", comprobanteId)
        // La conciliación del atajo nace sola con la compra (no es algo que una persona haga después): no es parte del rastro.
        .where("c.es_atajo", "=", false)
        .orderBy("c.registrado_en")
        .orderBy("c.id")
        .execute();
      return filas.map((f) => ({
        id: f.id,
        acto: f.acto === "ANULACION" ? "ANULACION" : "CONCILIACION",
        registradoPor: f.registrado_por,
        registradoEn: f.registrado_en,
      }));
    },
  };
}

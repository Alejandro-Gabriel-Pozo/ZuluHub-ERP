import type { Kysely } from "kysely";
import { esUuidCanonico, type EmpresaId } from "../../../primitivas/identificadores/marca";
import type { VentaSinEmisionDb } from "./esquema";

/** Lo que identifica a un comprobante cargado, para nombrarlo desde otro lado. Sin datos del cliente ni importes. */
export type NumeroDeComprobanteCargado = Readonly<{
  id: string;
  tipo: string;
  puntoDeVenta: number;
  numero: number;
  sucursalId: string;
}>;

export interface LecturaDeNumerosDeComprobantesCargados {
  numerosDe(
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<readonly NumeroDeComprobanteCargado[]>;
}

export function crearLecturaDeNumerosDeComprobantesCargados(
  db: Kysely<VentaSinEmisionDb>,
): LecturaDeNumerosDeComprobantesCargados {
  return {
    async numerosDe(empresa, ids) {
      const validos = ids.filter(esUuidCanonico);
      if (validos.length === 0) return [];
      const filas = await db
        .selectFrom("comprobante_de_venta_cargado as c")
        .innerJoin("punto_de_venta_externo as p", (j) =>
          j
            .onRef("p.empresa_id", "=", "c.empresa_id")
            .onRef("p.id", "=", "c.punto_de_venta_externo_id"),
        )
        .select(["c.id", "c.tipo", "c.numero", "c.sucursal_id", "p.numero as punto"])
        .where("c.empresa_id", "=", empresa)
        .where("c.id", "in", validos)
        .execute();
      return filas.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        puntoDeVenta: Number(f.punto),
        numero: Number(f.numero),
        sucursalId: f.sucursal_id,
      }));
    },
  };
}

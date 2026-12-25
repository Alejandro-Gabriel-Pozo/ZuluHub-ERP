import type { Kysely } from "kysely";
import type { ComandasDb } from "./esquema";

/** Qué pasó con lo anulado. `NO_APLICA`: la parte de un plato compartido que se sigue haciendo. */
export type DestinoDeLoAnulado = "VOLVIO_O_NO_SE_PREPARO" | "SE_PERDIO" | "NO_APLICA";

export type AnulacionPosterior = Readonly<{
  id: string;
  sucursalId: string;
  cuentaId: string;
  lineaId: string;
  avisoId: string | null;
  /** Texto decimal. */
  cantidad: string;
  /** Texto decimal con 2 decimales: lo que dejó de cobrarse. */
  importe: string;
  motivo: string;
  destino: DestinoDeLoAnulado;
  movimientoDeStockId: string | null;
  anuladaPor: string;
  anuladaEn: Date;
}>;

/** El registro de lo anulado después de enviado (0260). Solo inserción; la jornada la pone la base. */
export interface RepositorioDeAnulaciones {
  insertar(empresaId: string, fila: AnulacionPosterior): Promise<void>;
}

export function crearRepositorioDeAnulaciones(db: Kysely<ComandasDb>): RepositorioDeAnulaciones {
  return {
    async insertar(empresaId, fila) {
      await db
        .insertInto("anulacion_posterior")
        .values({
          id: fila.id,
          empresa_id: empresaId,
          sucursal_id: fila.sucursalId,
          cuenta_id: fila.cuentaId,
          linea_id: fila.lineaId,
          aviso_id: fila.avisoId,
          cantidad: fila.cantidad,
          moneda: "ARS",
          importe: fila.importe,
          motivo: fila.motivo,
          destino: fila.destino,
          movimiento_de_stock_id: fila.movimientoDeStockId,
          anulada_por: fila.anuladaPor,
          anulada_en: fila.anuladaEn,
        })
        .execute();
    },
  };
}

import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

/** Lo que identifica a la factura de una diferencia para mostrarla: la razón social que quedó en el comprobante, su número y la línea (descripción y unidad) de la que salió la diferencia. */
export type DatosParaMostrarDeUnaDiferencia = Readonly<{
  proveedorNombre: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  descripcionDeLaLinea: string | null;
  unidadDeLaLinea: string | null;
}>;

/** La clave con la que `datosParaMostrar` devuelve cada par. */
export const claveDeDatosParaMostrar = (comprobanteId: string, linea: number | null): string =>
  `${comprobanteId}|${linea ?? ""}`;

export interface LectorDeDatosParaMostrar {
  /** Para cada (factura, línea) pedida, lo que hace falta para mostrarla; la clave es `comprobanteId|linea` (`linea` vacía si la diferencia no es de una línea). Solo lee. */
  datosParaMostrar(
    empresa: EmpresaId,
    pares: readonly Readonly<{ comprobanteId: string; linea: number | null }>[],
  ): Promise<ReadonlyMap<string, DatosParaMostrarDeUnaDiferencia>>;
}

export function crearLectorDeDatosParaMostrar(db: Kysely<ComprasDb>): LectorDeDatosParaMostrar {
  return {
    async datosParaMostrar(empresa, pares) {
      const resultado = new Map<string, DatosParaMostrarDeUnaDiferencia>();
      const ids = [...new Set(pares.map((p) => p.comprobanteId).filter(esUuid))];
      if (ids.length === 0) return resultado;
      const facturas = await db
        .selectFrom("comprobante_de_proveedor as c")
        .select(["c.id", "c.proveedor_razon_social", "c.tipo", "c.punto_de_venta", "c.numero"])
        .where("c.empresa_id", "=", empresa)
        .where("c.id", "in", ids)
        .execute();
      const porId = new Map(facturas.map((f) => [f.id, f]));
      const conLinea = pares.filter((p) => p.linea !== null && esUuid(p.comprobanteId));
      const lineas =
        conLinea.length === 0
          ? []
          : await db
              .selectFrom("linea_de_comprobante as l")
              .select(["l.comprobante_id", "l.numero", "l.descripcion", "l.unidad"])
              .where("l.empresa_id", "=", empresa)
              .where("l.comprobante_id", "in", [...new Set(conLinea.map((p) => p.comprobanteId))])
              .where("l.numero", "in", [...new Set(conLinea.map((p) => p.linea as number))])
              .execute();
      const lineaPorClave = new Map(
        lineas.map((l) => [claveDeDatosParaMostrar(l.comprobante_id, l.numero), l]),
      );
      for (const p of pares) {
        const f = porId.get(p.comprobanteId);
        if (f === undefined) continue;
        const l = lineaPorClave.get(claveDeDatosParaMostrar(p.comprobanteId, p.linea));
        resultado.set(claveDeDatosParaMostrar(p.comprobanteId, p.linea), {
          proveedorNombre: f.proveedor_razon_social,
          tipo: f.tipo,
          puntoDeVenta: f.punto_de_venta,
          numero: f.numero,
          descripcionDeLaLinea: l?.descripcion ?? null,
          unidadDeLaLinea: l?.unidad ?? null,
        });
      }
      return resultado;
    },
  };
}

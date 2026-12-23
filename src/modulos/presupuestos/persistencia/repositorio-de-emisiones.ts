import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { Membrete } from "../dominio/documento";
import type { PresupuestosDb } from "./esquema";

export type Emision = Readonly<{
  id: string;
  presupuestoId: string;
  sucursalId: string;
  revision: number;
  plantillaId: string;
  /** Copia de lo impreso: razón social y domicilio nunca vacíos en una emisión. */
  membrete: Membrete & Readonly<{ razonSocial: string; domicilio: string }>;
  tamanoEnBytes: number;
  huellaSha256: string;
  clave: string;
  firmadaPor: string;
  firmadaEn: Date;
}>;

export interface RepositorioDeEmisiones {
  /** La emisión del presupuesto (hay una sola), o `null`. */
  delPresupuesto(empresa: EmpresaId, presupuestoId: string): Promise<Emision | null>;
  insertar(empresa: EmpresaId, emision: Emision): Promise<void>;
}

export function crearRepositorioDeEmisiones(db: Kysely<PresupuestosDb>): RepositorioDeEmisiones {
  return {
    async delPresupuesto(empresa, presupuestoId) {
      const f = await db
        .selectFrom("emision_de_presupuesto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("presupuesto_id", "=", presupuestoId)
        .executeTakeFirst();
      return f === undefined
        ? null
        : {
            id: f.id,
            presupuestoId: f.presupuesto_id,
            sucursalId: f.sucursal_id,
            revision: f.revision,
            plantillaId: f.plantilla_id,
            membrete: {
              razonSocial: f.razon_social,
              cuit: f.cuit,
              domicilio: f.domicilio,
              telefono: f.telefono,
              correo: f.correo,
              web: f.web,
              logoUrl: f.logo_url,
            },
            tamanoEnBytes: f.tamano_en_bytes,
            huellaSha256: f.huella_sha256,
            clave: f.clave_del_objeto,
            firmadaPor: f.firmada_por,
            firmadaEn: f.firmada_en,
          };
    },

    async insertar(empresa, e) {
      await db
        .insertInto("emision_de_presupuesto")
        .values({
          id: e.id,
          empresa_id: empresa,
          sucursal_id: e.sucursalId,
          presupuesto_id: e.presupuestoId,
          revision: e.revision,
          plantilla_id: e.plantillaId,
          razon_social: e.membrete.razonSocial,
          cuit: e.membrete.cuit,
          domicilio: e.membrete.domicilio,
          telefono: e.membrete.telefono,
          correo: e.membrete.correo,
          web: e.membrete.web,
          logo_url: e.membrete.logoUrl,
          tamano_en_bytes: e.tamanoEnBytes,
          huella_sha256: e.huellaSha256,
          clave_del_objeto: e.clave,
          firmada_por: e.firmadaPor,
          firmada_en: e.firmadaEn,
        })
        .execute();
    },
  };
}

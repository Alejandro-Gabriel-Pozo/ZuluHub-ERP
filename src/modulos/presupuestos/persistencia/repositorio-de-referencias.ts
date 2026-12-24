import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type {
  ClaseDeReferencia,
  SituacionDeReferencia,
  TipoDeDocumento,
} from "../dominio/referencia";
import type { PresupuestosDb } from "./esquema";

export type ArchivoDeReferencia = Readonly<{
  tipo: TipoDeDocumento;
  tamanoEnBytes: number;
  huellaSha256: string;
  clave: string;
}>;

export type Referencia = Readonly<{
  id: string;
  presupuestoId: string;
  sucursalId: string;
  clase: ClaseDeReferencia;
  numero: number;
  situacion: SituacionDeReferencia;
  revision: number;
  /** Solo con `ARCHIVO`. */
  archivo: ArchivoDeReferencia | null;
  registradaPor: string;
  registradaEn: Date;
}>;

export interface RepositorioDeReferencias {
  porId(empresa: EmpresaId, id: string): Promise<Referencia | null>;
  /** La que rige (la de número más alto) de esa clase, o `null` si nunca se cargó nada. */
  vigente(
    empresa: EmpresaId,
    presupuestoId: string,
    clase: ClaseDeReferencia,
  ): Promise<Referencia | null>;
  /** `false`: ya estaba ese id u otra persona registró ese número primero. */
  insertar(empresa: EmpresaId, referencia: Referencia): Promise<boolean>;
}

export function crearRepositorioDeReferencias(
  db: Kysely<PresupuestosDb>,
): RepositorioDeReferencias {
  const referencias = (empresa: EmpresaId) =>
    db.selectFrom("referencia_de_presupuesto").selectAll().where("empresa_id", "=", empresa);
  type Fila = Awaited<ReturnType<ReturnType<typeof referencias>["executeTakeFirst"]>>;
  const aReferencia = (f: Fila): Referencia | null =>
    f === undefined
      ? null
      : {
          id: f.id,
          presupuestoId: f.presupuesto_id,
          sucursalId: f.sucursal_id,
          clase: f.clase as ClaseDeReferencia,
          numero: f.numero,
          situacion: f.situacion as SituacionDeReferencia,
          revision: f.revision,
          // La base exige los cuatro juntos o ninguno.
          archivo:
            f.clave_del_objeto === null
              ? null
              : {
                  tipo: f.tipo_de_contenido as TipoDeDocumento,
                  tamanoEnBytes: f.tamano_en_bytes as number,
                  huellaSha256: f.huella_sha256 as string,
                  clave: f.clave_del_objeto,
                },
          registradaPor: f.registrada_por,
          registradaEn: f.registrada_en,
        };

  return {
    async porId(empresa, id) {
      return aReferencia(await referencias(empresa).where("id", "=", id).executeTakeFirst());
    },

    async vigente(empresa, presupuestoId, clase) {
      return aReferencia(
        await referencias(empresa)
          .where("presupuesto_id", "=", presupuestoId)
          .where("clase", "=", clase)
          .orderBy("numero", "desc")
          .limit(1)
          .executeTakeFirst(),
      );
    },

    async insertar(empresa, r) {
      const hecho = await db
        .insertInto("referencia_de_presupuesto")
        .values({
          id: r.id,
          empresa_id: empresa,
          sucursal_id: r.sucursalId,
          presupuesto_id: r.presupuestoId,
          clase: r.clase,
          numero: r.numero,
          situacion: r.situacion,
          revision: r.revision,
          tipo_de_contenido: r.archivo?.tipo ?? null,
          tamano_en_bytes: r.archivo?.tamanoEnBytes ?? null,
          huella_sha256: r.archivo?.huellaSha256 ?? null,
          clave_del_objeto: r.archivo?.clave ?? null,
          registrada_por: r.registradaPor,
          registrada_en: r.registradaEn,
        })
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return hecho.numInsertedOrUpdatedRows === 1n;
    },
  };
}

import type { Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ClaseDeImagen, TipoDeImagen } from "../dominio/imagen-de-plantilla";
import type { DatosDePlantilla } from "../dominio/plantilla";
import type { PresupuestosDb } from "./esquema";

export type ImagenGuardada = Readonly<{
  id: string;
  clase: ClaseDeImagen;
  tipo: TipoDeImagen;
  tamanoEnBytes: number;
  huellaSha256: string;
  clave: string;
}>;

export type PlantillaGuardada = DatosDePlantilla &
  Readonly<{
    id: string;
    version: number;
    cabeceraId: string | null;
    firmaId: string;
    huella: string;
  }>;

export interface RepositorioDePlantillas {
  /** La imagen de esa clase con ese contenido, o `null`. */
  imagenPorContenido(
    empresa: EmpresaId,
    clase: ClaseDeImagen,
    huella: string,
  ): Promise<ImagenGuardada | null>;
  imagenPorId(empresa: EmpresaId, id: string): Promise<ImagenGuardada | null>;
  /** `false`: ya estaba ese id o ese contenido (no se escribe nada). */
  insertarImagen(empresa: EmpresaId, imagen: ImagenGuardada, persona: string): Promise<boolean>;
  /** La de número más alto. */
  vigente(empresa: EmpresaId): Promise<PlantillaGuardada | null>;
  porId(empresa: EmpresaId, id: string): Promise<PlantillaGuardada | null>;
  /** `false`: ya estaba ese id u otra persona guardó esa versión primero. */
  insertar(empresa: EmpresaId, plantilla: PlantillaGuardada, persona: string): Promise<boolean>;
}

export function crearRepositorioDePlantillas(db: Kysely<PresupuestosDb>): RepositorioDePlantillas {
  const imagenes = (empresa: EmpresaId) =>
    db
      .selectFrom("archivo_de_presupuesto")
      .select([
        "id",
        "clase",
        "tipo_de_contenido",
        "tamano_en_bytes",
        "huella_sha256",
        "clave_del_objeto",
      ])
      .where("empresa_id", "=", empresa);
  const plantillas = (empresa: EmpresaId) =>
    db.selectFrom("plantilla_de_presupuesto").selectAll().where("empresa_id", "=", empresa);

  type FilaDeImagen = Awaited<ReturnType<ReturnType<typeof imagenes>["executeTakeFirst"]>>;
  type FilaDePlantilla = Awaited<ReturnType<ReturnType<typeof plantillas>["executeTakeFirst"]>>;
  const aImagen = (f: FilaDeImagen): ImagenGuardada | null =>
    f === undefined
      ? null
      : {
          id: f.id,
          clase: f.clase as ClaseDeImagen,
          tipo: f.tipo_de_contenido as TipoDeImagen,
          tamanoEnBytes: f.tamano_en_bytes,
          huellaSha256: f.huella_sha256,
          clave: f.clave_del_objeto,
        };
  const aPlantilla = (f: FilaDePlantilla): PlantillaGuardada | null =>
    f === undefined
      ? null
      : {
          id: f.id,
          version: f.version,
          razonSocial: f.razon_social,
          cuit: f.cuit,
          banco: f.banco,
          tipoDeCuenta: f.tipo_de_cuenta,
          cbu: f.cbu,
          alias: f.alias,
          telefono: f.telefono,
          correo: f.correo,
          web: f.web,
          direccion: f.direccion,
          firmante: f.firmante,
          cargo: f.cargo,
          cabeceraId: f.cabecera_id,
          firmaId: f.firma_id,
          huella: f.huella,
        };

  return {
    async imagenPorContenido(empresa, clase, huella) {
      return aImagen(
        await imagenes(empresa)
          .where("clase", "=", clase)
          .where("huella_sha256", "=", huella)
          .executeTakeFirst(),
      );
    },

    async imagenPorId(empresa, id) {
      return aImagen(await imagenes(empresa).where("id", "=", id).executeTakeFirst());
    },

    async insertarImagen(empresa, imagen, persona) {
      const r = await db
        .insertInto("archivo_de_presupuesto")
        .values({
          id: imagen.id,
          empresa_id: empresa,
          clase: imagen.clase,
          tipo_de_contenido: imagen.tipo,
          tamano_en_bytes: imagen.tamanoEnBytes,
          huella_sha256: imagen.huellaSha256,
          clave_del_objeto: imagen.clave,
          cargado_por: persona,
        })
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
    },

    async vigente(empresa) {
      return aPlantilla(
        await plantillas(empresa).orderBy("version", "desc").limit(1).executeTakeFirst(),
      );
    },

    async porId(empresa, id) {
      return aPlantilla(await plantillas(empresa).where("id", "=", id).executeTakeFirst());
    },

    async insertar(empresa, p, persona) {
      const r = await db
        .insertInto("plantilla_de_presupuesto")
        .values({
          id: p.id,
          empresa_id: empresa,
          version: p.version,
          razon_social: p.razonSocial,
          cuit: p.cuit,
          banco: p.banco,
          tipo_de_cuenta: p.tipoDeCuenta,
          cbu: p.cbu,
          alias: p.alias,
          telefono: p.telefono,
          correo: p.correo,
          web: p.web,
          direccion: p.direccion,
          firmante: p.firmante,
          cargo: p.cargo,
          cabecera_id: p.cabeceraId,
          firma_id: p.firmaId,
          huella: p.huella,
          creada_por: persona,
        })
        .onConflict((c) => c.doNothing())
        .executeTakeFirst();
      return r.numInsertedOrUpdatedRows === 1n;
    },
  };
}

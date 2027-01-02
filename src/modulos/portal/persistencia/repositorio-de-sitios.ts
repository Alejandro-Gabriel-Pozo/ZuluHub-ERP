import { sql, type Kysely } from "kysely";
import type { EmpresaId } from "../../../primitivas/identificadores/marca";
import type { ContenidoDelSitio, Sitio } from "../dominio/sitio";
import type { TablasDeSitio } from "./esquema-de-sitio";

export type SitioDb = TablasDeSitio;

export interface RepositorioDeSitios {
  delaEmpresa(empresa: EmpresaId): Promise<Sitio | null>;
  /** Como `delaEmpresa`, turnando a quienes escriben el sitio de la misma empresa, exista o no todavía. */
  bloquearDeLaEmpresa(empresa: EmpresaId): Promise<Sitio | null>;
  /** Alta idempotente por `id`: `false` si el `id` ya estaba. Nace sin publicar. */
  insertar(
    empresa: EmpresaId,
    alta: Readonly<{ id: string; contenido: ContenidoDelSitio; creadoPor: string }>,
  ): Promise<boolean>;
  /** `false` si la versión ya no es esa. */
  actualizarContenido(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    contenido: ContenidoDelSitio,
  ): Promise<boolean>;
  publicar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    publicado: boolean,
  ): Promise<boolean>;
}

const columnas = (c: ContenidoDelSitio) => ({
  titulo: c.encabezado,
  titulo_de_sucursales: c.tituloDeSucursales,
  texto: c.texto,
});

export function crearRepositorioDeSitios(db: Kysely<SitioDb>): RepositorioDeSitios {
  async function leer(empresa: EmpresaId, bloquear: boolean): Promise<Sitio | null> {
    if (bloquear)
      await sql`select pg_advisory_xact_lock(hashtextextended(${`sitio:${empresa}`}, 0))`.execute(
        db,
      );
    let consulta = db.selectFrom("sitio_de_empresa").selectAll().where("empresa_id", "=", empresa);
    if (bloquear) consulta = consulta.forUpdate();
    const f = await consulta.executeTakeFirst();
    return f === undefined
      ? null
      : {
          id: f.id,
          empresaId: f.empresa_id,
          encabezado: f.titulo,
          tituloDeSucursales: f.titulo_de_sucursales,
          texto: f.texto,
          publicado: f.publicado,
          version: f.version,
        };
  }
  const cambiar = async (
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambio: Partial<ReturnType<typeof columnas> & { publicado: boolean }>,
  ): Promise<boolean> => {
    const r = await db
      .updateTable("sitio_de_empresa")
      .set(cambio)
      .where("empresa_id", "=", empresa)
      .where("id", "=", id)
      .where("version", "=", versionEsperada)
      .executeTakeFirst();
    return r.numUpdatedRows === 1n;
  };
  return {
    delaEmpresa: (empresa) => leer(empresa, false),
    bloquearDeLaEmpresa: (empresa) => leer(empresa, true),
    async insertar(empresa, alta) {
      const fila = await db
        .insertInto("sitio_de_empresa")
        .values({
          id: alta.id,
          empresa_id: empresa,
          ...columnas(alta.contenido),
          creado_por: alta.creadoPor,
        })
        .onConflict((c) => c.column("id").doNothing())
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    actualizarContenido: (empresa, id, version, contenido) =>
      cambiar(empresa, id, version, columnas(contenido)),
    publicar: (empresa, id, version, publicado) => cambiar(empresa, id, version, { publicado }),
  };
}

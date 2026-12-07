import { sql, type Kysely, type Selectable } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";
import { insertarIdempotente } from "./insertar-idempotente";

export type FichaDeOpcion = Readonly<{
  id: string;
  grupoClave: string;
  nombre: string;
  nombreClave: string;
  descripcion: string;
  activa: boolean;
  version: number;
}>;

export type AltaDeFichaDeOpcion = Readonly<{
  id: string;
  grupoClave: string;
  nombre: string;
  nombreClave: string;
  descripcion: string;
  creadoPor: PersonaId | null;
}>;

export type CambiosDeFichaDeOpcion = Readonly<{ descripcion: string; activa: boolean }>;

/** La opción de un producto vista para vincularla: su grupo (por clave) y su ficha de hoy. */
export type OpcionParaVincular = Readonly<{
  id: string;
  productoId: string;
  grupoClave: string;
  nombreClave: string;
  fichaId: string | null;
}>;

/** Una opción del producto con su ficha (o `null`) y las claves con las que se busca una ficha para ella: su grupo y su nombre (las que se guardaron al crearlos). */
export type VinculoDeOpcion = Readonly<{
  opcionId: string;
  grupoClave: string;
  nombreClave: string;
  ficha: FichaDeOpcion | null;
}>;

export type FichaConUso = Readonly<{ ficha: FichaDeOpcion; opcionesVinculadas: number }>;

/**
 * Las fichas de opción por empresa (0126). Todo filtra por empresa y corre en la transacción de quien llama (que autoriza y audita). Nada se borra: una ficha se desactiva. Lo que
 * identifica a la ficha (grupo y nombre) no cambia; solo se reescribe la descripción o se activa/desactiva, con control de versión.
 */
export interface RepositorioDeFichasDeOpcion {
  obtener(empresa: EmpresaId, id: string): Promise<FichaDeOpcion | null>;
  /** Como `obtener`, tomando la fila (`FOR UPDATE`): serializa a quienes cambian la misma ficha. */
  bloquear(empresa: EmpresaId, id: string): Promise<FichaDeOpcion | null>;
  /** La ficha de ese grupo y nombre (por clave), tomada `FOR UPDATE`; `null` si no hay. */
  buscarPorClave(
    empresa: EmpresaId,
    grupoClave: string,
    nombreClave: string,
  ): Promise<FichaDeOpcion | null>;
  /** Crea la ficha con el `id` que genera la base y la devuelve; un (grupo, nombre) repetido lo rechaza la base (`ficha_de_opcion_nombre_uk`). Para «Guardar» el grupo, que no manda ids de ficha. */
  crear(empresa: EmpresaId, alta: Omit<AltaDeFichaDeOpcion, "id">): Promise<FichaDeOpcion>;
  /** `false` si ya había una ficha con ese `id` (la repetición). Un (grupo, nombre) repetido lo rechaza la base (`ficha_de_opcion_nombre_uk`). */
  insertar(empresa: EmpresaId, alta: AltaDeFichaDeOpcion): Promise<boolean>;
  /** Cambia solo si la versión es la esperada; `null` si ya no lo es (o no es de la empresa). */
  actualizar(
    empresa: EmpresaId,
    id: string,
    versionEsperada: number,
    cambios: CambiosDeFichaDeOpcion,
  ): Promise<FichaDeOpcion | null>;
  /** Todas las fichas (activas o no) con cuántas opciones las usan, por grupo y nombre. */
  todas(empresa: EmpresaId): Promise<readonly FichaConUso[]>;
  /** La opción del producto con su grupo (por clave) y su ficha; `null` si no es de ese producto. */
  opcionParaVincular(
    empresa: EmpresaId,
    productoId: string,
    opcionId: string,
  ): Promise<OpcionParaVincular | null>;
  /** Pone (o saca, con `null`) la ficha de la opción. La base exige que sea del mismo grupo y nombre, y que esté activa al vincular. */
  vincular(
    empresa: EmpresaId,
    productoId: string,
    opcionId: string,
    fichaId: string | null,
  ): Promise<boolean>;
  /** Las fichas ACTIVAS de las opciones del producto, por id de opción (lo que «Copiar de otro producto» lleva al destino). */
  fichasActivasDeLasOpciones(
    empresa: EmpresaId,
    productoId: string,
  ): Promise<ReadonlyMap<string, FichaDeOpcion>>;
  /** Cada opción del producto con su ficha (activa o no), o `null` si no tiene: lo que la pantalla muestra y lo que decide si se puede vincular. */
  vinculosDelProducto(empresa: EmpresaId, productoId: string): Promise<readonly VinculoDeOpcion[]>;
}

const esUuid = (texto: string): boolean => FORMA_DE_UUID.test(texto);

type FilaDeFicha = Selectable<CatalogoDb["ficha_de_opcion"]>;
const aFicha = (f: FilaDeFicha): FichaDeOpcion => ({
  id: f.id,
  grupoClave: f.grupo_clave,
  nombre: f.nombre,
  nombreClave: f.nombre_clave,
  descripcion: f.descripcion,
  activa: f.activa,
  version: f.version,
});

export function crearRepositorioDeFichasDeOpcion(
  db: Kysely<CatalogoDb>,
): RepositorioDeFichasDeOpcion {
  async function leer(empresa: EmpresaId, id: string, bloquear: boolean) {
    if (!esUuid(id)) return null;
    let consulta = db
      .selectFrom("ficha_de_opcion")
      .selectAll()
      .where("empresa_id", "=", empresa)
      .where("id", "=", id);
    if (bloquear) consulta = consulta.forUpdate();
    const f = await consulta.executeTakeFirst();
    return f === undefined ? null : aFicha(f);
  }
  return {
    obtener: (empresa, id) => leer(empresa, id, false),
    bloquear: (empresa, id) => leer(empresa, id, true),
    async buscarPorClave(empresa, grupoClave, nombreClave) {
      const f = await db
        .selectFrom("ficha_de_opcion")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("grupo_clave", "=", grupoClave)
        .where("nombre_clave", "=", nombreClave)
        .forUpdate()
        .executeTakeFirst();
      return f === undefined ? null : aFicha(f);
    },
    async crear(empresa, alta) {
      const f = await db
        .insertInto("ficha_de_opcion")
        .values({
          empresa_id: empresa,
          grupo_clave: alta.grupoClave,
          nombre: alta.nombre,
          nombre_clave: alta.nombreClave,
          descripcion: alta.descripcion,
          creado_por: alta.creadoPor,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      return aFicha(f);
    },
    async insertar(empresa, alta) {
      const nueva = () =>
        db.insertInto("ficha_de_opcion").values({
          id: alta.id,
          empresa_id: empresa,
          grupo_clave: alta.grupoClave,
          nombre: alta.nombre,
          nombre_clave: alta.nombreClave,
          descripcion: alta.descripcion,
          creado_por: alta.creadoPor,
        });
      const f = await insertarIdempotente(
        () =>
          nueva()
            .onConflict((oc) => oc.doNothing())
            .returning("id")
            .executeTakeFirst(),
        async () =>
          (await db
            .selectFrom("ficha_de_opcion")
            .select("id")
            .where("empresa_id", "=", empresa)
            .where("id", "=", alta.id)
            .executeTakeFirst()) !== undefined,
        () => nueva().returning("id").executeTakeFirstOrThrow(),
      );
      return f !== undefined;
    },
    async actualizar(empresa, id, versionEsperada, cambios) {
      if (!esUuid(id)) return null;
      const f = await db
        .updateTable("ficha_de_opcion")
        .set({ descripcion: cambios.descripcion, activa: cambios.activa })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returningAll()
        .executeTakeFirst();
      return f === undefined ? null : aFicha(f);
    },
    async todas(empresa) {
      const filas = await db
        .selectFrom("ficha_de_opcion as f")
        .leftJoin("opcion as o", (join) =>
          join.onRef("o.ficha_id", "=", "f.id").onRef("o.empresa_id", "=", "f.empresa_id"),
        )
        .selectAll("f")
        .select(sql<string>`count(o.id)`.as("opciones"))
        .where("f.empresa_id", "=", empresa)
        .groupBy("f.id")
        .orderBy("f.grupo_clave")
        .orderBy("f.nombre_clave")
        .execute();
      return filas.map((fila) => ({
        ficha: aFicha(fila),
        opcionesVinculadas: Number(fila.opciones),
      }));
    },
    async opcionParaVincular(empresa, productoId, opcionId) {
      if (!esUuid(productoId) || !esUuid(opcionId)) return null;
      const fila = await db
        .selectFrom("opcion as o")
        .innerJoin("grupo_de_elecciones as g", (join) =>
          join.onRef("g.id", "=", "o.grupo_id").onRef("g.empresa_id", "=", "o.empresa_id"),
        )
        .select([
          "o.id as id",
          "o.producto_id as producto_id",
          "o.nombre_clave as nombre_clave",
          "o.ficha_id as ficha_id",
          "g.nombre_clave as grupo_clave",
        ])
        .where("o.empresa_id", "=", empresa)
        .where("o.producto_id", "=", productoId)
        .where("o.id", "=", opcionId)
        .forUpdate("o")
        .executeTakeFirst();
      return fila === undefined
        ? null
        : {
            id: fila.id,
            productoId: fila.producto_id,
            grupoClave: fila.grupo_clave,
            nombreClave: fila.nombre_clave,
            fichaId: fila.ficha_id,
          };
    },
    async vincular(empresa, productoId, opcionId, fichaId) {
      if (!esUuid(productoId) || !esUuid(opcionId)) return false;
      const fila = await db
        .updateTable("opcion")
        .set({ ficha_id: fichaId })
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", productoId)
        .where("id", "=", opcionId)
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    async fichasActivasDeLasOpciones(empresa, productoId) {
      const mapa = new Map<string, FichaDeOpcion>();
      if (!esUuid(productoId)) return mapa;
      const filas = await db
        .selectFrom("opcion as o")
        .innerJoin("ficha_de_opcion as f", (join) =>
          join.onRef("f.id", "=", "o.ficha_id").onRef("f.empresa_id", "=", "o.empresa_id"),
        )
        .selectAll("f")
        .select("o.id as opcion_id")
        .where("o.empresa_id", "=", empresa)
        .where("o.producto_id", "=", productoId)
        .where("f.activa", "=", true)
        .execute();
      for (const f of filas) mapa.set(f.opcion_id, aFicha(f));
      return mapa;
    },
    async vinculosDelProducto(empresa, productoId) {
      if (!esUuid(productoId)) return [];
      const filas = await db
        .selectFrom("opcion as o")
        .leftJoin("ficha_de_opcion as f", (join) =>
          join.onRef("f.id", "=", "o.ficha_id").onRef("f.empresa_id", "=", "o.empresa_id"),
        )
        .innerJoin("grupo_de_elecciones as g", (join) =>
          join.onRef("g.id", "=", "o.grupo_id").onRef("g.empresa_id", "=", "o.empresa_id"),
        )
        .select([
          "o.id as opcion_id",
          "o.nombre_clave as o_nombre_clave",
          "g.nombre_clave as g_nombre_clave",
          "f.id as f_id",
          "f.grupo_clave as f_grupo_clave",
          "f.nombre as f_nombre",
          "f.nombre_clave as f_nombre_clave",
          "f.descripcion as f_descripcion",
          "f.activa as f_activa",
          "f.version as f_version",
        ])
        .where("o.empresa_id", "=", empresa)
        .where("o.producto_id", "=", productoId)
        .orderBy("o.orden")
        .orderBy("o.id")
        .execute();
      return filas.map((f) => ({
        opcionId: f.opcion_id,
        grupoClave: f.g_nombre_clave,
        nombreClave: f.o_nombre_clave,
        ficha:
          f.f_id === null ||
          f.f_grupo_clave === null ||
          f.f_nombre === null ||
          f.f_nombre_clave === null ||
          f.f_descripcion === null ||
          f.f_activa === null ||
          f.f_version === null
            ? null
            : {
                id: f.f_id,
                grupoClave: f.f_grupo_clave,
                nombre: f.f_nombre,
                nombreClave: f.f_nombre_clave,
                descripcion: f.f_descripcion,
                activa: f.f_activa,
                version: f.f_version,
              },
      }));
    },
  };
}

import { sql, type Kysely } from "kysely";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComponenteDeConjunto, PlatoDeLista, ProductoParaElCombo } from "../dominio/conjuntos";
import {
  grupoDeEleccionesId,
  opcionId,
  productoId,
  seccionDeCartaId,
  type ProductoId,
} from "../dominio/identificadores";
import { nombreContiene } from "./como-prefijo";
import type { CatalogoDb } from "./esquema";
import { FORMA_DE_UUID } from "./filas";
import { insertarIdempotente } from "./insertar-idempotente";

/**
 * Los combos (0181, E8): el producto de clase CONJUNTO y su contenido versionado. Es el ÚNICO lugar del catálogo que lee y escribe un combo: los caminos del producto
 * común no lo ven (`repositorio-de-productos.ts`). El contenido es de solo inserción: guardar es insertar una versión nueva completa (la base exige que no se
 * complete después, C2). Todo filtra por la empresa y una clave que no es un uuid no es de nada.
 */

/** Un combo guardado: lo que el catálogo sabe del producto CONJUNTO (sin alícuota ni sección: no los tiene). */
export type ComboGuardado = Readonly<{
  id: ProductoId;
  nombre: string;
  nombreClave: string;
  activo: boolean;
}>;

export type VersionDeConjunto = Readonly<{
  id: string;
  numero: number;
  componentes: readonly ComponenteDeConjunto[];
}>;

export type AltaDeCombo = Readonly<{
  id: ProductoId;
  nombre: string;
  nombreClave: string;
  creadoPor: PersonaId | null;
}>;

export type AltaDeVersion = Readonly<{
  id: string;
  productoId: ProductoId;
  numero: number;
  componentes: readonly ComponenteDeConjunto[];
  /** La persona del contexto; la base exige que exista y sea ella (`conjunto_version_persona_del_contexto`). */
  creadaPor: PersonaId | null;
  creadaEn: Date;
}>;

export type FiltroDeCombos = Readonly<{
  texto?: string | undefined;
  despuesDe?: Readonly<{ nombreClave: string; id: string }> | undefined;
  limite: number;
}>;

export type RepositorioDeConjuntos = Readonly<{
  /** El combo, bloqueado (`FOR UPDATE`): dos guardados o cambios de estado del mismo combo se ordenan acá. */
  bloquear(empresa: EmpresaId, id: string): Promise<ComboGuardado | null>;
  obtener(empresa: EmpresaId, id: string): Promise<ComboGuardado | null>;
  /** `false` si el `id` ya existía (de un combo o de cualquier producto): la repetición la decide el caso de uso. */
  insertarCombo(empresa: EmpresaId, alta: AltaDeCombo): Promise<boolean>;
  cambiarActivo(empresa: EmpresaId, id: ProductoId, activo: boolean): Promise<ComboGuardado | null>;
  /** La versión vigente (la de mayor número) con su contenido completo, o `null` si el combo no tiene ninguna. */
  ultimaVersion(empresa: EmpresaId, producto: ProductoId): Promise<VersionDeConjunto | null>;
  /** Una versión por su id (la que selló una línea vendida): de solo inserción, así que es la misma que se vendió. */
  version(empresa: EmpresaId, id: string): Promise<VersionDeConjunto | null>;
  insertarVersion(empresa: EmpresaId, alta: AltaDeVersion): Promise<void>;
  /** Los datos de cada producto que se valida como lugar fijo o plato de lista (con sus grupos y opciones, también las inactivas). */
  productosParaElCombo(
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, ProductoParaElCombo>>;
  listar(empresa: EmpresaId, filtro: FiltroDeCombos): Promise<ComboGuardado[]>;
  /** Cuántos lugares tiene la versión vigente (la de mayor número) de cada combo pedido, en una sola lectura. Un combo sin versión no figura. */
  cantidadDeLugares(
    empresa: EmpresaId,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
}>;

const aCombo = (f: {
  id: string;
  nombre: string;
  nombre_clave: string;
  activo: boolean;
}): ComboGuardado => ({
  id: productoId(f.id),
  nombre: f.nombre,
  nombreClave: f.nombre_clave,
  activo: f.activo,
});

const COLUMNAS_DEL_COMBO = ["id", "nombre", "nombre_clave", "activo"] as const;

export function crearRepositorioDeConjuntos(db: Kysely<CatalogoDb>): RepositorioDeConjuntos {
  const combos = (empresa: EmpresaId) =>
    db
      .selectFrom("producto")
      .select(COLUMNAS_DEL_COMBO)
      .where("empresa_id", "=", empresa)
      .where("clase_de_uso", "=", "CONJUNTO");
  /** El contenido completo de una versión (lugares, listas y opciones predefinidas), en orden de posición. */
  const contenido = async (
    empresa: EmpresaId,
    version: Readonly<{ id: string; numero: number }>,
  ): Promise<VersionDeConjunto> => {
    const lugares = await db
      .selectFrom("componente_de_conjunto")
      .selectAll()
      .where("empresa_id", "=", empresa)
      .where("version_id", "=", version.id)
      .orderBy("posicion")
      .execute();
    const platos = await db
      .selectFrom("candidato_de_componente")
      .selectAll()
      .where("empresa_id", "=", empresa)
      .where("version_id", "=", version.id)
      .orderBy("posicion")
      .orderBy("orden")
      .execute();
    const opciones = await db
      .selectFrom("opcion_predefinida_de_candidato")
      .select(["posicion", "producto_id", "opcion_id"])
      .where("empresa_id", "=", empresa)
      .where("version_id", "=", version.id)
      .orderBy("opcion_id")
      .execute();
    const medidas = await db
      .selectFrom("medida_de_candidato")
      .select(["posicion", "producto_id", "variante_opcion_id"])
      .where("empresa_id", "=", empresa)
      .where("version_id", "=", version.id)
      .orderBy("orden")
      .execute();
    const componentes = lugares.map((l): ComponenteDeConjunto => {
      if (l.tipo === "FIJO" && l.producto_id !== null) {
        return {
          tipo: "FIJO",
          cantidad: l.cantidad,
          productoId: productoId(l.producto_id),
          varianteOpcionId: l.variante_opcion_id === null ? null : opcionId(l.variante_opcion_id),
        };
      }
      const lista = platos
        .filter((p) => p.posicion === l.posicion)
        .map((p): PlatoDeLista => ({
          productoId: productoId(p.producto_id),
          varianteOpcionId: p.variante_opcion_id === null ? null : opcionId(p.variante_opcion_id),
          opcionIds: opciones
            .filter((o) => o.posicion === p.posicion && o.producto_id === p.producto_id)
            .map((o) => opcionId(o.opcion_id)),
          medidas: medidas
            .filter((m) => m.posicion === p.posicion && m.producto_id === p.producto_id)
            .map((m) => opcionId(m.variante_opcion_id)),
        }));
      if (l.tipo === "ELECCION_EN_SECCION" && l.seccion_de_carta_id !== null) {
        return {
          tipo: "ELECCION_EN_SECCION",
          cantidad: l.cantidad,
          seccionDeCartaId: seccionDeCartaId(l.seccion_de_carta_id),
          platos: lista,
        };
      }
      if (l.tipo === "ELECCION_EN_LISTA" && l.seccion_de_carta_id === null) {
        return { tipo: "ELECCION_EN_LISTA", cantidad: l.cantidad, platos: lista };
      }
      // La base no deja guardar otra forma (`componente_forma_ck`): leerla es una falla, no un dato.
      throw new RangeError(`lugar de combo inválido en la base: ${l.tipo}`);
    });
    return { id: version.id, numero: version.numero, componentes };
  };
  return {
    async bloquear(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await combos(empresa).where("id", "=", id).forUpdate().executeTakeFirst();
      return fila === undefined ? null : aCombo(fila);
    },
    async obtener(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await combos(empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aCombo(fila);
    },
    async insertarCombo(empresa, alta) {
      const alta_ = () =>
        db.insertInto("producto").values({
          id: alta.id,
          empresa_id: empresa,
          nombre: alta.nombre,
          nombre_clave: alta.nombreClave,
          tipo: "BIEN",
          clase_de_uso: "CONJUNTO",
          unidad_base_id: "UNIDAD",
          dimension: "CONTEO",
          unidad_de_venta_id: "UNIDAD",
          paso_minimo: "1",
          creado_por: alta.creadoPor,
        });
      const fila = await insertarIdempotente(
        () =>
          alta_()
            .onConflict((oc) => oc.doNothing())
            .returning("id")
            .executeTakeFirst(),
        async () =>
          (await db
            .selectFrom("producto")
            .select("id")
            .where("empresa_id", "=", empresa)
            .where("id", "=", alta.id)
            .executeTakeFirst()) !== undefined,
        () => alta_().returning("id").executeTakeFirstOrThrow(),
      );
      return fila !== undefined;
    },
    async cambiarActivo(empresa, id, activo) {
      const fila = await db
        .updateTable("producto")
        .set({ activo })
        .where("empresa_id", "=", empresa)
        .where("clase_de_uso", "=", "CONJUNTO")
        .where("id", "=", id)
        .returning(COLUMNAS_DEL_COMBO)
        .executeTakeFirst();
      return fila === undefined ? null : aCombo(fila);
    },
    async ultimaVersion(empresa, producto) {
      if (!FORMA_DE_UUID.test(producto)) return null;
      const version = await db
        .selectFrom("version_de_conjunto")
        .select(["id", "numero"])
        .where("empresa_id", "=", empresa)
        .where("producto_id", "=", producto)
        .orderBy("numero", "desc")
        .limit(1)
        .executeTakeFirst();
      return version === undefined ? null : contenido(empresa, version);
    },
    async version(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const version = await db
        .selectFrom("version_de_conjunto")
        .select(["id", "numero"])
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return version === undefined ? null : contenido(empresa, version);
    },
    async insertarVersion(empresa, alta) {
      await db
        .insertInto("version_de_conjunto")
        .values({
          id: alta.id,
          empresa_id: empresa,
          producto_id: alta.productoId,
          numero: alta.numero,
          componentes: alta.componentes.length,
          creada_por: alta.creadaPor,
          creada_en: alta.creadaEn,
        })
        .execute();
      for (const [indice, c] of alta.componentes.entries()) {
        const posicion = indice + 1;
        await db
          .insertInto("componente_de_conjunto")
          .values({
            empresa_id: empresa,
            version_id: alta.id,
            posicion,
            tipo: c.tipo,
            cantidad: c.cantidad,
            producto_id: c.tipo === "FIJO" ? c.productoId : null,
            variante_opcion_id: c.tipo === "FIJO" ? c.varianteOpcionId : null,
            seccion_de_carta_id: c.tipo === "ELECCION_EN_SECCION" ? c.seccionDeCartaId : null,
            candidatos: c.tipo === "FIJO" ? 0 : c.platos.length,
          })
          .execute();
        if (c.tipo === "FIJO") continue;
        for (const [orden, plato] of c.platos.entries()) {
          await db
            .insertInto("candidato_de_componente")
            .values({
              empresa_id: empresa,
              version_id: alta.id,
              posicion,
              producto_id: plato.productoId,
              orden: orden + 1,
              variante_opcion_id: plato.varianteOpcionId,
              opciones_predefinidas: plato.opcionIds.length,
              medidas: plato.medidas.length,
            })
            .execute();
          for (const [ordenDeMedida, medida] of plato.medidas.entries()) {
            await db
              .insertInto("medida_de_candidato")
              .values({
                empresa_id: empresa,
                version_id: alta.id,
                posicion,
                producto_id: plato.productoId,
                variante_opcion_id: medida,
                orden: ordenDeMedida + 1,
              })
              .execute();
          }
          if (plato.opcionIds.length === 0) continue;
          // El grupo de cada opción lo pone la base desde la opción misma (no lo manda nadie): la clave primaria asegura una por grupo.
          await sql`
            insert into opcion_predefinida_de_candidato (empresa_id, version_id, posicion, producto_id, grupo_id, opcion_id)
            select o.empresa_id, ${alta.id}::uuid, ${posicion}, o.producto_id, o.grupo_id, o.id
              from opcion o
             where o.empresa_id = ${empresa}::uuid and o.producto_id = ${plato.productoId}::uuid
               and o.id = any(${[...plato.opcionIds]}::uuid[])`.execute(db);
        }
      }
    },
    async productosParaElCombo(empresa, ids) {
      const validos = [...new Set(ids.filter((id) => FORMA_DE_UUID.test(id)))];
      const salida = new Map<string, ProductoParaElCombo>();
      if (validos.length === 0) return salida;
      const productos = await db
        .selectFrom("producto")
        .select(["id", "clase_de_uso", "activo", "se_vende", "seccion_de_carta_id"])
        .where("empresa_id", "=", empresa)
        .where("id", "in", validos)
        .execute();
      const grupos = await db
        .selectFrom("grupo_de_elecciones")
        .select(["id", "producto_id", "clase", "activo"])
        .where("empresa_id", "=", empresa)
        .where("producto_id", "in", validos)
        .orderBy("orden")
        .orderBy("id")
        .execute();
      const opciones = await db
        .selectFrom("opcion")
        .select(["id", "grupo_id", "activa"])
        .where("empresa_id", "=", empresa)
        .where("producto_id", "in", validos)
        .orderBy("orden")
        .orderBy("id")
        .execute();
      for (const p of productos) {
        salida.set(p.id, {
          productoId: productoId(p.id),
          esConjunto: p.clase_de_uso === "CONJUNTO",
          activo: p.activo,
          seVende: p.se_vende,
          seccionDeCartaId:
            p.seccion_de_carta_id === null ? null : seccionDeCartaId(p.seccion_de_carta_id),
          grupos: grupos
            .filter((g) => g.producto_id === p.id)
            .map((g) => ({
              id: grupoDeEleccionesId(g.id),
              clase: g.clase,
              activo: g.activo,
              opciones: opciones
                .filter((o) => o.grupo_id === g.id)
                .map((o) => ({ id: opcionId(o.id), activa: o.activa })),
            })),
        });
      }
      return salida;
    },
    async listar(empresa, filtro) {
      let consulta = combos(empresa);
      if (filtro.texto !== undefined && filtro.texto !== "") {
        consulta = consulta.where(nombreContiene("nombre_clave", filtro.texto));
      }
      if (filtro.despuesDe !== undefined) {
        const { nombreClave, id } = filtro.despuesDe;
        consulta = consulta.where(sql<boolean>`(nombre_clave, id) > (${nombreClave}, ${id}::uuid)`);
      }
      const filas = await consulta
        .orderBy("nombre_clave")
        .orderBy("id")
        .limit(filtro.limite)
        .execute();
      return filas.map(aCombo);
    },
    async cantidadDeLugares(empresa, ids) {
      const validos = ids.filter((id) => FORMA_DE_UUID.test(id));
      if (validos.length === 0) return new Map();
      const filas = await db
        .selectFrom("version_de_conjunto")
        .select(["producto_id", "componentes"])
        .distinctOn("producto_id")
        .where("empresa_id", "=", empresa)
        .where("producto_id", "in", validos)
        .orderBy("producto_id")
        .orderBy("numero", "desc")
        .execute();
      return new Map(filas.map((f) => [f.producto_id, Number(f.componentes)]));
    },
  };
}

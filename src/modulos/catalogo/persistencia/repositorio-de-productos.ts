import { sql, type Kysely } from "kysely";
import type { PartesDeDireccion } from "../../../capacidades/activos/direccion-externa";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { CLASES_DE_USO, seConsumeLaClase, type ClaseDeUso } from "../dominio/clases";
import type { ProductoId, SeccionDeCartaId } from "../dominio/identificadores";
import type { Producto } from "../dominio/modelo";
import type { FichaValida } from "../dominio/producto";
import { nombreContiene } from "./como-prefijo";
import type { CatalogoDb } from "./esquema";
import { aProducto, columnasDeFicha, FORMA_DE_UUID, productosComunes } from "./filas";
import { insertarIdempotente } from "./insertar-idempotente";
import { actualizarFotoDeProducto } from "./repositorio-de-productos-foto";

export type SeccionDeCarta = Readonly<{
  id: SeccionDeCartaId;
  nombre: string;
  orden: number;
  activa: boolean;
  version: number;
}>;

export type AltaDeProducto = Readonly<{
  id: ProductoId;
  claseDeUso: ClaseDeUso;
  ficha: FichaValida;
  unidadBaseId: string;
  dimension: string;
  unidadDeVentaId: string;
  pasoMinimo: string;
  faltaCompletar: boolean;
  creadoPor: PersonaId | null;
}>;

export type FiltroDeProductos = Readonly<{
  texto?: string | undefined;
  /** Una clase o varias; una lista vacía no trae nada (fail closed). */
  claseDeUso?: ClaseDeUso | readonly ClaseDeUso[] | undefined;
  faltaCompletar?: boolean | undefined;
  activo?: boolean | undefined;
  /** `true`: solo los que no son miembros vigentes de NINGUNA familia de la empresa. */
  sinFamilia?: boolean | undefined;
  /** `true`: solo los que no tienen código interno (la asignación masiva de códigos). */
  sinCodigo?: boolean | undefined;
  /** Solo los productos de esa sección de la carta (de la empresa: otra empresa, un id inexistente o que no es un uuid dan una lista vacía). */
  seccionId?: string | undefined;
  /** Paginación por `(nombre_clave, id)`: lo que viene después de este par. */
  despuesDe?: Readonly<{ nombreClave: string; id: string }> | undefined;
  limite: number;
}>;

export type ProductoDeLista = Readonly<{ producto: Producto; nombreClave: string }>;

export interface RepositorioDeProductos {
  /**
   * El producto con `SELECT … FOR UPDATE`: serializa a los comandos de un mismo producto (precio, opciones, consumo, copia, datos) sin
   * reintentos y sin estados a medias; los de productos distintos no se esperan. `null` si no existe o es de otra empresa.
   */
  bloquear(empresa: EmpresaId, id: string): Promise<Producto | null>;
  obtener(empresa: EmpresaId, id: string): Promise<Producto | null>;
  /**
   * `INSERT … ON CONFLICT (id) DO NOTHING`: `true` si insertó, `false` si ya había un producto con ese id (visible o no). Un nombre, código
   * o código de barras repetido NO es un conflicto del id: sale como error de unicidad.
   */
  insertar(empresa: EmpresaId, alta: AltaDeProducto): Promise<boolean>;
  actualizarFicha(
    empresa: EmpresaId,
    id: ProductoId,
    versionEsperada: number,
    ficha: FichaValida,
  ): Promise<Producto | null>;
  actualizarFoto(
    empresa: EmpresaId,
    id: ProductoId,
    versionEsperada: number,
    cambios: Readonly<{ foto: PartesDeDireccion | null; fotoVisible: boolean }>,
  ): Promise<Producto | null>;
  cambiarActivo(empresa: EmpresaId, id: ProductoId, activo: boolean): Promise<Producto | null>;
  /**
   * Fija la clase (solo VENDIBLE <-> REVENTA y sin nada atado: lo decide el disparador de 0170, no este método). Si algo lo ata, la base rechaza con `producto_clase_con_dependencias` y no queda nada a medias.
   */
  cambiarClase(empresa: EmpresaId, id: ProductoId, clase: ClaseDeUso): Promise<Producto | null>;
  cambiarFormaDeVenta(
    empresa: EmpresaId,
    id: ProductoId,
    unidadDeVentaId: string,
    pasoMinimo: string,
    /** Las fracciones que se ofrecen, ascendentes; vacío = sin fracciones (siempre se manda: una forma nueva las reemplaza). */
    porciones: readonly number[],
  ): Promise<Producto | null>;
  /** Sube la versión del conjunto de opciones (y, por el disparador, la del producto). */
  subirVersionDeOpciones(empresa: EmpresaId, id: ProductoId): Promise<Producto | null>;
  listar(empresa: EmpresaId, filtro: FiltroDeProductos): Promise<ProductoDeLista[]>;
  /**
   * Toma el turno de la empresa para asignar códigos (`pg_advisory_xact_lock`, se suelta sola al terminar la transacción): los lotes de una misma empresa se turnan, así dos lotes que piden «A1» y «a1» no
   * pasan los dos el chequeo de repetidos (el índice único de la base distingue mayúsculas). Se llama ANTES de leer los códigos en uso. La edición a mano de un solo producto NO toma este turno (riesgo menor declarado).
   */
  tomarElTurnoDeLosCodigos(empresa: EmpresaId): Promise<void>;
  /** Todos los códigos internos que ya usa la empresa (cualquier producto, activo o no), para decidir repetidos. */
  codigosEnUso(
    empresa: EmpresaId,
  ): Promise<ReadonlyArray<Readonly<{ productoId: string; codigo: string }>>>;
  /**
   * Fija el código SOLO si el producto todavía no tiene (`UPDATE … WHERE codigo IS NULL`): nunca pisa uno ya cargado. `true` si lo escribió. El disparador del producto sube su versión; la
   * restricción única de la base es la última defensa contra un repetido exacto.
   */
  asignarCodigo(empresa: EmpresaId, id: string, codigo: string): Promise<boolean>;
  /**
   * ¿Hay un producto ACTIVO que muestra «Sin precio»? La regla es la de `precioDeListaDe` (se vende, sin grupo de variantes activo y sin precio vigente de la empresa en `en`), escrita en SQL para preguntar con una sola sentencia
   * y parar en el primero. `test/integracion/catalogo-hay-sin-precio.test.ts` comprueba que coincide con la lista.
   */
  hayVendiblesSinPrecio(empresa: EmpresaId, en: Date): Promise<boolean>;
  /** Productos activos con opciones para copiar (distintos de `excepto`). */
  conOpciones(empresa: EmpresaId, excepto: ProductoId): Promise<Producto[]>;
  /** Insumos elegibles: materia prima, insumo y reventa, activos. */
  insumosElegibles(
    empresa: EmpresaId,
    texto: string | undefined,
    limite: number,
  ): Promise<Producto[]>;

  obtenerSeccion(empresa: EmpresaId, id: string): Promise<SeccionDeCarta | null>;
  insertarSeccion(
    empresa: EmpresaId,
    id: SeccionDeCartaId,
    nombre: string,
    nombreClave: string,
    orden: number,
  ): Promise<boolean>;
  actualizarSeccion(
    empresa: EmpresaId,
    id: SeccionDeCartaId,
    versionEsperada: number,
    cambios: Readonly<{ nombre: string; nombreClave: string; orden: number }>,
  ): Promise<SeccionDeCarta | null>;
  desactivarSeccion(empresa: EmpresaId, id: SeccionDeCartaId): Promise<SeccionDeCarta | null>;
  listarSecciones(empresa: EmpresaId): Promise<SeccionDeCarta[]>;
}

export function aSeccion(f: {
  id: string;
  nombre: string;
  orden: number;
  activa: boolean;
  version: number;
}): SeccionDeCarta {
  return {
    id: f.id as SeccionDeCartaId,
    nombre: f.nombre,
    orden: f.orden,
    activa: f.activa,
    version: f.version,
  };
}

export function crearRepositorioDeProductos(db: Kysely<CatalogoDb>): RepositorioDeProductos {
  return {
    async bloquear(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await productosComunes(db, empresa)
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async obtener(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const fila = await productosComunes(db, empresa).where("id", "=", id).executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async insertar(empresa, alta) {
      const f = alta.ficha;
      const alta_ = () =>
        db.insertInto("producto").values({
          id: alta.id,
          empresa_id: empresa,
          ...columnasDeFicha(f),
          tipo: "BIEN",
          clase_de_uso: alta.claseDeUso,
          unidad_base_id: alta.unidadBaseId,
          dimension: alta.dimension,
          unidad_de_venta_id: alta.unidadDeVentaId,
          paso_minimo: alta.pasoMinimo,
          falta_completar: alta.faltaCompletar,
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
    async actualizarFicha(empresa, id, versionEsperada, ficha) {
      const fila = await db
        .updateTable("producto")
        .set({ ...columnasDeFicha(ficha), falta_completar: false })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    actualizarFoto: (empresa, id, versionEsperada, cambios) =>
      actualizarFotoDeProducto(db, empresa, id, versionEsperada, cambios),
    async cambiarActivo(empresa, id, activo) {
      const fila = await db
        .updateTable("producto")
        .set({ activo })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async cambiarClase(empresa, id, clase) {
      const fila = await db
        .updateTable("producto")
        .set({ clase_de_uso: clase })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async cambiarFormaDeVenta(empresa, id, unidadDeVentaId, pasoMinimo, porciones) {
      const fila = await db
        .updateTable("producto")
        .set({
          unidad_de_venta_id: unidadDeVentaId,
          paso_minimo: pasoMinimo,
          porciones_ofrecidas: [...porciones],
        })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async subirVersionDeOpciones(empresa, id) {
      const fila = await db
        .updateTable("producto")
        .set({ version_de_opciones: sql`version_de_opciones + 1` })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async hayVendiblesSinPrecio(empresa, en) {
      const r = await sql<{ hay: boolean }>`
        select exists (
          select 1 from producto p
           where p.empresa_id = ${empresa}::uuid and p.activo and p.se_vende
             and not exists (
               select 1 from grupo_de_elecciones g
                where g.empresa_id = p.empresa_id and g.producto_id = p.id and g.clase = 'VARIANTE' and g.activo)
             and (select v.precio from precio_vigente(p.empresa_id, p.id, null::uuid, null::uuid, ${en}::timestamptz) v limit 1) is null
        ) as hay`.execute(db);
      return r.rows[0]?.hay === true;
    },
    async listar(empresa, filtro) {
      let consulta = productosComunes(db, empresa);
      if (filtro.texto !== undefined && filtro.texto !== "") {
        consulta = consulta.where(nombreContiene("nombre_clave", filtro.texto));
      }
      if (filtro.sinFamilia === true) {
        // Sin familia vigente (el índice `miembro_vigente_producto_uk` lo cubre): se resuelve en la consulta para que la página venga completa.
        consulta = consulta.where(
          sql<boolean>`not exists (select 1 from miembro_de_familia m where m.empresa_id = producto.empresa_id and m.producto_id = producto.id and m.quitado_en is null)`,
        );
      }
      if (filtro.sinCodigo === true) consulta = consulta.where("codigo", "is", null);
      if (filtro.claseDeUso !== undefined) {
        const clases =
          typeof filtro.claseDeUso === "string" ? [filtro.claseDeUso] : filtro.claseDeUso;
        if (clases.length === 0) return [];
        consulta = consulta.where("clase_de_uso", "in", clases);
      }
      if (filtro.faltaCompletar !== undefined)
        consulta = consulta.where("falta_completar", "=", filtro.faltaCompletar);
      if (filtro.activo !== undefined) consulta = consulta.where("activo", "=", filtro.activo);
      if (filtro.seccionId !== undefined) {
        // Un texto que no es un uuid no puede ser el id de ninguna sección: lista vacía, no un error de formato de la base.
        if (!FORMA_DE_UUID.test(filtro.seccionId)) return [];
        consulta = consulta.where("seccion_de_carta_id", "=", filtro.seccionId);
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
      return filas.map((f) => ({ producto: aProducto(f), nombreClave: f.nombre_clave }));
    },
    async tomarElTurnoDeLosCodigos(empresa) {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`codigos-de-producto:${empresa}`}, 0))`.execute(
        db,
      );
    },
    async codigosEnUso(empresa) {
      const filas = await db
        .selectFrom("producto")
        .select(["id", "codigo"])
        .where("empresa_id", "=", empresa)
        .where("codigo", "is not", null)
        .execute();
      return filas.map((f) => ({ productoId: f.id, codigo: f.codigo as string }));
    },
    async asignarCodigo(empresa, id, codigo) {
      if (!FORMA_DE_UUID.test(id)) return false;
      const fila = await db
        .updateTable("producto")
        .set({ codigo })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("codigo", "is", null)
        .returning("id")
        .executeTakeFirst();
      return fila !== undefined;
    },
    async conOpciones(empresa, excepto) {
      const filas = await db
        .selectFrom("producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("activo", "=", true)
        .where("id", "<>", excepto)
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom("grupo_de_elecciones")
              .select("id")
              .whereRef("grupo_de_elecciones.producto_id", "=", "producto.id")
              .where("grupo_de_elecciones.empresa_id", "=", empresa),
          ),
        )
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      return filas.map(aProducto);
    },
    async insumosElegibles(empresa, texto, limite) {
      let consulta = db
        .selectFrom("producto")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("activo", "=", true)
        .where("clase_de_uso", "in", CLASES_DE_USO.filter(seConsumeLaClase));
      if (texto !== undefined && texto !== "") {
        consulta = consulta.where(nombreContiene("nombre_clave", texto));
      }
      const filas = await consulta.orderBy("nombre_clave").orderBy("id").limit(limite).execute();
      return filas.map(aProducto);
    },
    async obtenerSeccion(empresa, id) {
      if (!FORMA_DE_UUID.test(id)) return null;
      const f = await db
        .selectFrom("seccion_de_carta")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .executeTakeFirst();
      return f === undefined ? null : aSeccion(f);
    },
    async insertarSeccion(empresa, id, nombre, nombreClave, orden) {
      const alta = () =>
        db
          .insertInto("seccion_de_carta")
          .values({ id, empresa_id: empresa, nombre, nombre_clave: nombreClave, orden });
      const f = await insertarIdempotente(
        () =>
          alta()
            .onConflict((oc) => oc.doNothing())
            .returning("id")
            .executeTakeFirst(),
        async () =>
          (await db
            .selectFrom("seccion_de_carta")
            .select("id")
            .where("empresa_id", "=", empresa)
            .where("id", "=", id)
            .executeTakeFirst()) !== undefined,
        () => alta().returning("id").executeTakeFirstOrThrow(),
      );
      return f !== undefined;
    },
    async actualizarSeccion(empresa, id, versionEsperada, cambios) {
      const f = await db
        .updateTable("seccion_de_carta")
        .set({ nombre: cambios.nombre, nombre_clave: cambios.nombreClave, orden: cambios.orden })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .where("version", "=", versionEsperada)
        .returningAll()
        .executeTakeFirst();
      return f === undefined ? null : aSeccion(f);
    },
    async desactivarSeccion(empresa, id) {
      const f = await db
        .updateTable("seccion_de_carta")
        .set({ activa: false })
        .where("empresa_id", "=", empresa)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return f === undefined ? null : aSeccion(f);
    },
    async listarSecciones(empresa) {
      const filas = await db
        .selectFrom("seccion_de_carta")
        .selectAll()
        .where("empresa_id", "=", empresa)
        .where("activa", "=", true)
        .orderBy("orden")
        .orderBy("nombre_clave")
        .orderBy("id")
        .execute();
      return filas.map(aSeccion);
    },
  };
}

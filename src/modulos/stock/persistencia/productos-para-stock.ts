import { sql, type Kysely, type Selectable } from "kysely";
import type {
  ClaseDeUso,
  GrupoParaCostear,
  PrecioDeVentaParaStock,
  ProductosParaStock,
  ProductoParaStock,
} from "../../catalogo/publico";
import { CLASES_DE_USO, ivaEnPuntosDelProducto } from "../../catalogo/publico";
import type { StockDb } from "./esquema";
import { esUuid } from "./filas";

/** Una clase que la base guarda y el catálogo no conoce es una falla, no un dato: nunca se autoriza a ciegas. */
function claseDeUso(texto: string): ClaseDeUso {
  const clase = CLASES_DE_USO.find((c) => c === texto);
  if (clase === undefined) throw new RangeError(`clase de uso inválida en la base: ${texto}`);
  return clase;
}

const aProducto = (fila: Selectable<StockDb["producto"]>): ProductoParaStock => ({
  id: fila.id,
  nombre: fila.nombre,
  nombreClave: fila.nombre_clave,
  claseDeUso: claseDeUso(fila.clase_de_uso),
  tipo: fila.tipo === "SERVICIO" ? "SERVICIO" : "BIEN",
  activo: fila.activo,
  unidadBaseId: fila.unidad_base_id,
  dimension: fila.dimension,
});

/**
 * El lector que el catálogo promete (`ProductosParaStock`), sobre las columnas que declara `tablas.ts`. Un combo (clase CONJUNTO, 0181) no tiene stock propio: para stock
 * no existe (su consumo sale de los platos que lleva). Previene: un error interno al leer una clase que stock no conoce.
 */
export function crearProductosParaStock(db: Kysely<StockDb>): ProductosParaStock {
  const columnas = [
    "id",
    "empresa_id",
    "nombre",
    "nombre_clave",
    "clase_de_uso",
    "tipo",
    "unidad_base_id",
    "dimension",
    "activo",
  ] as const;
  return {
    async obtener(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("producto")
        .select(columnas)
        .where("empresa_id", "=", empresa)
        .where("clase_de_uso", "<>", "CONJUNTO")
        .where("id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async bloquearCompartido(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await db
        .selectFrom("producto")
        .select(columnas)
        .where("empresa_id", "=", empresa)
        .where("clase_de_uso", "<>", "CONJUNTO")
        .where("id", "=", id)
        .forShare()
        .executeTakeFirst();
      return fila === undefined ? null : aProducto(fila);
    },
    async porIds(empresa, ids) {
      const validos = ids.filter(esUuid);
      if (validos.length === 0) return [];
      const filas = await db
        .selectFrom("producto")
        .select(columnas)
        .where("empresa_id", "=", empresa)
        .where("clase_de_uso", "<>", "CONJUNTO")
        .where("id", "in", validos)
        .orderBy("id")
        .execute();
      return filas.map(aProducto);
    },
    async consumoDeVersiones(empresa, versiones) {
      const porVersion = new Map<
        string,
        Array<{ insumoId: string; cantidad: string; escalaConTamano: boolean }>
      >();
      const validas = versiones.filter(esUuid);
      if (validas.length === 0) return porVersion;
      const filas = await db
        .selectFrom("consumo_de_opcion")
        .select(["version_de_opcion_id", "insumo_id", "cantidad", "escala_con_tamano"])
        .where("empresa_id", "=", empresa)
        .where("version_de_opcion_id", "in", validas)
        .orderBy("version_de_opcion_id")
        .orderBy("numero")
        .execute();
      for (const f of filas) {
        const lineas = porVersion.get(f.version_de_opcion_id) ?? [];
        lineas.push({
          insumoId: f.insumo_id,
          cantidad: f.cantidad,
          escalaConTamano: f.escala_con_tamano,
        });
        porVersion.set(f.version_de_opcion_id, lineas);
      }
      return porVersion;
    },
    async precioDeVenta(
      empresa,
      productoId,
      sucursalId,
      en,
    ): Promise<PrecioDeVentaParaStock | null> {
      if (!esUuid(productoId)) return null;
      // Una sucursal mal escrita es una falla, nunca «la de la empresa» en silencio.
      if (sucursalId !== null && !esUuid(sucursalId)) {
        throw new RangeError("sucursal inválida para leer el precio");
      }
      // La regla (la sucursal si tiene el suyo, si no la empresa) vive en la base: `precio_vigente`, el único lector de precios.
      const { rows } = await sql<{
        precio_id: string | null;
        precio: string | null;
        unidad_id: string | null;
        paso: string | null;
        unidad_base_id: string;
        alicuota_iva: string | null;
      }>`select v.id as precio_id, v.precio::text as precio, v.unidad_id, v.paso_minimo::text as paso, p.unidad_base_id, p.alicuota_iva
           from public.producto p
           left join lateral public.precio_vigente(${empresa}::uuid, p.id, null::uuid, ${sucursalId}::uuid, ${en.toISOString()}::timestamptz) v on true
          where p.empresa_id = ${empresa}::uuid and p.id = ${productoId}::uuid`.execute(db);
      const fila = rows[0];
      if (
        fila === undefined ||
        fila.precio_id === null ||
        fila.unidad_id === null ||
        fila.paso === null
      ) {
        return null;
      }
      return {
        precio: fila.precio,
        unidadDelPrecioId: fila.unidad_id,
        pasoMinimo: fila.paso,
        unidadBaseId: fila.unidad_base_id,
        ivaEnPuntos: fila.alicuota_iva === null ? null : ivaEnPuntosDelProducto(fila.alicuota_iva),
      };
    },
    async eleccionesDelProducto(empresa, productoId, sucursalId, en) {
      if (!esUuid(productoId)) return [];
      // Una sucursal mal escrita es una falla, nunca «la de la empresa» en silencio.
      if (sucursalId !== null && !esUuid(sucursalId)) {
        throw new RangeError("sucursal inválida para leer las opciones");
      }
      // La versión vigente de cada opción es la de mayor número; el recargo de la sucursal (si tiene el suyo y no es nulo) manda sobre el de la versión, igual que al cotizar.
      const { rows } = await sql<{
        grupo_id: string;
        grupo_nombre: string;
        clase: string;
        es_obligatorio: boolean;
        admite_varias: boolean;
        opcion_id: string;
        version_id: string;
        nombre: string;
        recargo: string;
      }>`select g.id as grupo_id, g.nombre as grupo_nombre, g.clase, g.es_obligatorio, g.admite_varias, o.id as opcion_id, v.id as version_id, v.nombre,
                case when pv.sucursal_id is not null and pv.precio is not null then pv.precio::text else v.recargo::text end as recargo
           from public.grupo_de_elecciones g
           join public.opcion o on o.empresa_id = g.empresa_id and o.grupo_id = g.id
           join lateral (select vv.id, vv.nombre, vv.recargo from public.version_de_opcion vv
                          where vv.empresa_id = o.empresa_id and vv.opcion_id = o.id order by vv.numero desc limit 1) v on true
           left join lateral public.precio_vigente(g.empresa_id, g.producto_id, o.id, ${sucursalId}::uuid, ${en.toISOString()}::timestamptz) pv on true
          where g.empresa_id = ${empresa}::uuid and g.producto_id = ${productoId}::uuid and g.activo and not g.es_tamano and g.clase <> 'VARIANTE' and o.activa
          order by g.orden, g.id, o.orden, o.id`.execute(db);
      const grupos = new Map<
        string,
        GrupoParaCostear & { opciones: GrupoParaCostear["opciones"][number][] }
      >();
      for (const f of rows) {
        if (f.clase !== "INCLUIDA" && f.clase !== "ADICIONAL") {
          throw new RangeError(`clase de grupo inválida en la base: ${f.clase}`);
        }
        const grupo = grupos.get(f.grupo_id) ?? {
          grupoId: f.grupo_id,
          nombre: f.grupo_nombre,
          clase: f.clase,
          esObligatorio: f.es_obligatorio,
          admiteVarias: f.admite_varias,
          opciones: [],
        };
        grupo.opciones.push({
          opcionId: f.opcion_id,
          versionId: f.version_id,
          nombre: f.nombre,
          recargoConIva: f.recargo,
        });
        grupos.set(f.grupo_id, grupo);
      }
      return [...grupos.values()];
    },
    async factoresDeTamano(empresa, versiones) {
      const factores = new Map<string, string>();
      const validas = versiones.filter(esUuid);
      if (validas.length === 0) return factores;
      const filas = await db
        .selectFrom("version_de_opcion")
        .select(["id", "factor_de_tamano"])
        .where("empresa_id", "=", empresa)
        .where("id", "in", validas)
        .execute();
      for (const f of filas) factores.set(f.id, f.factor_de_tamano);
      return factores;
    },
  };
}

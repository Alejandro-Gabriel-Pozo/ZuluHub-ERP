import type { Kysely } from "kysely";
import { empresaId } from "../../../primitivas/identificadores/marca";
import type {
  GrupoLeido,
  OpcionLeida,
  PrecioLeido,
  ProductoLeido,
} from "../dominio/carta-publicada";
import type { CatalogoDb } from "./esquema";
import { imagenDeCarta } from "./filas-de-carta";
import { crearRepositorioDePrecios } from "./repositorio-de-precios";

/** Lo que el precio de la carta necesita de un producto, sin su sección (la pone quien llama). */
export type ProductoLeidoSinSeccion = Omit<ProductoLeido, "seccionId">;

/** Las columnas de `producto` que se leen para armar un producto de la carta. */
export type FilaDeProductoParaLaCarta = Readonly<{
  id: string;
  nombre: string;
  descripcion_en_vidriera: string | null;
  activo: boolean;
  foto_proveedor: string | null;
  foto_cuenta: string | null;
  foto_id_publico: string | null;
  foto_version: string | null;
  foto_extension: string | null;
  foto_visible: boolean;
}>;

const CLASES_DE_GRUPO = ["VARIANTE", "INCLUIDA", "ADICIONAL"] as const;

/** Lo que la base guarda y el dominio no conoce es una falla, no un dato: nunca se sirve a ciegas. */
function claseDe(texto: string): GrupoLeido["clase"] {
  const clase = CLASES_DE_GRUPO.find((c) => c === texto);
  if (clase === undefined) throw new RangeError(`estado inválido en la base: ${texto}`);
  return clase;
}

const aPrecioLeido = (
  f: Readonly<{ precio: string | null; sucursalId: string | null }> | null,
): PrecioLeido | null => (f === null ? null : { precio: f.precio, sucursalId: f.sucursalId });

/**
 * Los grupos, las opciones y los precios VIGENTES en una sucursal de unos productos, tal como los necesita el precio de la carta (`listaDePreciosParaLaCarta`, la regla única de
 * DEC-CAT-036). UNA lectura para dos caminos: la carta pública (con el rol público, `lector-publico-de-carta.ts`) y la lista de platos de «Carta en línea» (con el rol de la app,
 * `lector-de-platos-de-carta.ts`). Cada consulta lleva su lista de columnas explícita (el rol público solo lee lo otorgado). Devuelve cada fila con lo leído, en el mismo orden.
 */
export async function leerProductosParaLaCarta<F extends FilaDeProductoParaLaCarta>(
  k: Kysely<CatalogoDb>,
  entrada: Readonly<{ empresa: string; sucursal: string; ahora: Date; filas: readonly F[] }>,
): Promise<ReadonlyArray<Readonly<{ fila: F; leido: ProductoLeidoSinSeccion }>>> {
  const { empresa, sucursal, ahora, filas } = entrada;
  const precios = crearRepositorioDePrecios(k);
  const ids = filas.map((p) => p.id);
  const gruposFilas =
    ids.length === 0
      ? []
      : await k
          .selectFrom("grupo_de_elecciones")
          .select(["id", "producto_id", "clase", "nombre", "es_obligatorio", "aparece_en_la_guia"])
          .where("empresa_id", "=", empresa)
          .where("producto_id", "in", ids)
          .orderBy("producto_id")
          .orderBy("orden")
          .orderBy("id")
          .execute();
  const gruposIds = gruposFilas.map((g) => g.id);
  const opcionesFilas =
    gruposIds.length === 0
      ? []
      : await k
          .selectFrom("opcion")
          .select(["id", "grupo_id", "ficha_id"])
          .where("empresa_id", "=", empresa)
          .where("grupo_id", "in", gruposIds)
          .orderBy("grupo_id")
          .orderBy("orden")
          .orderBy("id")
          .execute();
  const versiones = new Map<string, { numero: number; nombre: string; recargo: string }>();
  if (opcionesFilas.length > 0) {
    const filas = await k
      .selectFrom("version_de_opcion")
      .select(["opcion_id", "numero", "nombre", "recargo"])
      .where("empresa_id", "=", empresa)
      .where(
        "opcion_id",
        "in",
        opcionesFilas.map((o) => o.id),
      )
      .execute();
    for (const f of filas) {
      const actual = versiones.get(f.opcion_id);
      if (actual === undefined || f.numero > actual.numero) versiones.set(f.opcion_id, f);
    }
  }

  // La descripción de la opción sale de su ficha (0126), solo si la ficha está activa: una ficha desactivada deja de mostrar su texto sin desvincular nada.
  const fichaIds = [
    ...new Set(opcionesFilas.flatMap((o) => (o.ficha_id === null ? [] : [o.ficha_id]))),
  ];
  const descripciones = new Map<string, string>();
  if (fichaIds.length > 0) {
    const fichas = await k
      .selectFrom("ficha_de_opcion")
      .select(["id", "descripcion"])
      .where("empresa_id", "=", empresa)
      .where("id", "in", fichaIds)
      .where("activa", "=", true)
      .execute();
    for (const f of fichas) descripciones.set(f.id, f.descripcion);
  }

  const precioDe = async (producto: string, opcion: string | null) =>
    aPrecioLeido(await precios.vigente(empresaId(empresa), producto, opcion, sucursal, ahora));
  const productos: Array<Readonly<{ fila: F; leido: ProductoLeidoSinSeccion }>> = [];
  for (const p of filas) {
    const grupos: GrupoLeido[] = [];
    for (const g of gruposFilas.filter((x) => x.producto_id === p.id)) {
      const clase = claseDe(g.clase);
      const opciones: OpcionLeida[] = [];
      for (const o of opcionesFilas.filter((x) => x.grupo_id === g.id)) {
        const version = versiones.get(o.id);
        if (version === undefined) continue;
        opciones.push({
          nombre: version.nombre,
          recargoDeLaVersion: version.recargo,
          descripcion: o.ficha_id === null ? null : (descripciones.get(o.ficha_id) ?? null),
          // Las opciones incluidas no llevan precio propio (recargo siempre 0): no se pregunta.
          precio: clase === "INCLUIDA" ? null : await precioDe(p.id, o.id),
        });
      }
      grupos.push({
        titulo: g.nombre,
        clase,
        esObligatorio: g.es_obligatorio,
        apareceEnLaGuia: g.aparece_en_la_guia,
        opciones,
      });
    }
    const conTamanos = grupos.some((g) => g.clase === "VARIANTE");
    productos.push({
      fila: p,
      leido: {
        id: p.id,
        nombre: p.nombre,
        descripcion: p.descripcion_en_vidriera,
        activo: p.activo,
        // Con tamaños el precio vive en cada tamaño: el del producto sin opción no se pregunta.
        precioBase: conTamanos ? null : await precioDe(p.id, null),
        grupos,
        foto: imagenDeCarta(
          {
            proveedor: p.foto_proveedor,
            cuenta: p.foto_cuenta,
            idPublico: p.foto_id_publico,
            version: p.foto_version,
            extension: p.foto_extension,
          },
          "foto",
        ),
        fotoVisible: p.foto_visible,
      },
    });
  }
  return productos;
}

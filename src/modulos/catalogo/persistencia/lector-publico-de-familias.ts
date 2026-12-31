import { sql, type Kysely } from "kysely";
import { esFormaDeLaFamiliaEnLaCarta } from "../../../capacidades/experiencia/vidriera/formas-de-familia";
import type { FamiliaLeida } from "../dominio/carta-publicada";
import type { CatalogoDb } from "./esquema";

/**
 * Las familias que agrupan en la carta pública (FAM-2), leídas con el rol público dentro de la transacción de la visita (ya con `app.codigo_de_carta` puesto por quien llama). Activas y con «Agrupar en
 * la carta» encendido, con sus miembros VIGENTES en el orden de la familia. El rol público lee solo lo otorgado por columna (0079, 0160 y 0163: NO `nombre_en_familia_clave`) y la política deja ver solo las de la
 * empresa de esa carta en línea. La sección de cada miembro sale de los productos que el rol público VE: la base no le deja ver los desactivados ni los ocultos en esa sucursal (0149), así que un miembro
 * que no se ve queda afuera de la regla «misma sección» (que en Catálogo mira a todos): ocultar una gaseosa en un local no desarma el grupo de las demás (DEC-CAT-031).
 */
export async function leerLasFamiliasDeLaCarta(
  k: Kysely<CatalogoDb>,
  empresa: string,
  productos: readonly Readonly<{ id: string; seccion_de_vidriera_id: string | null }>[],
): Promise<readonly FamiliaLeida[]> {
  const familiasFilas = await k
    .selectFrom("familia_de_producto")
    .select([
      "id",
      "nombre",
      "activa",
      "agrupar_en_vidriera",
      "forma_en_la_vidriera",
      "mayor_precio_primero",
      "orden",
    ])
    .where("empresa_id", "=", empresa)
    .where("activa", "=", true)
    .where("agrupar_en_vidriera", "=", true)
    .orderBy(sql`lower(nombre)`)
    .orderBy("id")
    .execute();
  if (familiasFilas.length === 0) return [];
  const miembrosFilas = await k
    .selectFrom("miembro_de_familia")
    .select(["familia_id", "producto_id", "posicion", "nombre_en_familia"])
    .where("empresa_id", "=", empresa)
    .where("quitado_en", "is", null)
    .orderBy("familia_id")
    .orderBy("posicion")
    .orderBy("producto_id")
    .execute();
  const seccionDelProducto = new Map(
    productos.map((p) => [p.id, p.seccion_de_vidriera_id] as const),
  );
  return familiasFilas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    activa: f.activa,
    agruparEnCarta: f.agrupar_en_vidriera,
    // Un valor que no es de la lista (no debería llegar: lo impide el CHECK) se lee como «sin elegir»: rige la regla automática.
    formaEnLaCarta: esFormaDeLaFamiliaEnLaCarta(f.forma_en_la_vidriera)
      ? f.forma_en_la_vidriera
      : null,
    mayorPrecioPrimero: f.mayor_precio_primero,
    orden: f.orden,
    miembros: miembrosFilas
      .filter((m) => m.familia_id === f.id && seccionDelProducto.has(m.producto_id))
      .map((m) => ({
        productoId: m.producto_id,
        seccionId: seccionDelProducto.get(m.producto_id) ?? null,
        nombreEnLaFamilia: m.nombre_en_familia,
      })),
  }));
}

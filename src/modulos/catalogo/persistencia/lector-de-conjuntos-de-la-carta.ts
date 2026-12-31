import type { Kysely } from "kysely";
import { empresaId } from "../../../primitivas/identificadores/marca";
import {
  conjuntoSeOfreceEnLaCarta,
  type LugarDelConjunto,
  type PlatoVisibleEnLaCarta,
} from "../dominio/conjunto-en-la-carta";
import type { ProductoLeido } from "../dominio/carta-publicada";
import type { CatalogoDb } from "./esquema";
import { crearRepositorioDePrecios } from "./repositorio-de-precios";

/** Lo que de un combo se lee de `producto` (con el rol público, la política de 0212 deja ver solo los prendidos en esta carta). */
export type FilaDeConjuntoParaLaCarta = Readonly<{ id: string; nombre: string; activo: boolean }>;

/**
 * Las PROMOCIONES de la carta pública de un local (E8-T10, PR-E3; migración 0212): las que el gerente prendió («Sale en la carta») Y que hoy se pueden ofrecer, porque todo lo que llevan
 * está en la carta (`conjuntoSeOfreceEnLaCarta`, la regla única). Se muestran como un plato más: su nombre y su precio, en la sección que el gerente eligió; sin foto, sin descripción, sin
 * opciones. SOLO LECTURA, con el rol público: lo que se ve lo deciden las políticas de 0212, que miran `app.codigo_de_carta`.
 *
 * Es la ruta caliente de la carta: sale en CINCO consultas como máximo, sin importar cuántas promociones ni cuántos platos haya (no una por promoción ni por plato): el interruptor, las
 * versiones, los lugares, los platos de lista y los precios, todo por lote. Sin promociones prendidas, UNA sola. Los platos que cuentan son los que `visibles` ya trae (los que la
 * carta del local muestra), no se vuelven a juzgar acá.
 */
export async function leerLosConjuntosDeLaCarta(
  k: Kysely<CatalogoDb>,
  entrada: Readonly<{
    empresa: string;
    sucursal: string;
    ahora: Date;
    /** Los combos que la política dejó ver (los demás productos se ignoran). */
    filas: readonly FilaDeConjuntoParaLaCarta[];
    visibles: readonly PlatoVisibleEnLaCarta[];
  }>,
): Promise<ReadonlyArray<ProductoLeido>> {
  const { empresa, sucursal } = entrada;
  const prendidos = await k
    .selectFrom("conjunto_en_la_vidriera")
    .select(["producto_id", "seccion_de_vidriera_id"])
    .where("empresa_id", "=", empresa)
    .where("sucursal_id", "=", sucursal)
    .where("sale", "=", true)
    .orderBy("producto_id")
    .execute();
  const combos = entrada.filas.flatMap((f) => {
    const p = prendidos.find((x) => x.producto_id === f.id);
    return p === undefined || !f.activo ? [] : [{ fila: f, seccionId: p.seccion_de_vidriera_id }];
  });
  if (combos.length === 0) return [];
  const ids = combos.map((c) => c.fila.id);

  // La versión vigente de cada promoción: la de mayor número.
  const versiones = await k
    .selectFrom("version_de_conjunto")
    .select(["id", "producto_id", "numero"])
    .where("empresa_id", "=", empresa)
    .where("producto_id", "in", ids)
    .execute();
  const vigentes = new Map<string, { id: string; numero: number }>();
  for (const v of versiones) {
    const actual = vigentes.get(v.producto_id);
    if (actual === undefined || v.numero > actual.numero) vigentes.set(v.producto_id, v);
  }
  const versionIds = [...vigentes.values()].map((v) => v.id);
  if (versionIds.length === 0) return [];
  const componentes = await k
    .selectFrom("componente_de_conjunto")
    .select(["version_id", "posicion", "tipo", "producto_id", "seccion_de_vidriera_id"])
    .where("empresa_id", "=", empresa)
    .where("version_id", "in", versionIds)
    .orderBy("version_id")
    .orderBy("posicion")
    .execute();
  const candidatos = await k
    .selectFrom("candidato_de_componente")
    .select(["version_id", "posicion", "producto_id"])
    .where("empresa_id", "=", empresa)
    .where("version_id", "in", versionIds)
    .execute();
  const precios = await crearRepositorioDePrecios(k).vigentes(
    empresaId(empresa),
    ids,
    sucursal,
    entrada.ahora,
  );

  const lugaresDe = (versionId: string): LugarDelConjunto[] =>
    componentes
      .filter((c) => c.version_id === versionId)
      .flatMap((c): LugarDelConjunto[] => {
        if (c.tipo === "FIJO") {
          return c.producto_id === null ? [] : [{ tipo: "FIJO", productoId: c.producto_id }];
        }
        if (c.seccion_de_vidriera_id === null) return [];
        return [
          {
            tipo: "ELECCION_EN_SECCION",
            seccionId: c.seccion_de_vidriera_id,
            candidatos: candidatos
              .filter((x) => x.version_id === versionId && x.posicion === c.posicion)
              .map((x) => x.producto_id),
          },
        ];
      });

  return combos.flatMap(({ fila, seccionId }): ProductoLeido[] => {
    const version = vigentes.get(fila.id);
    const precio = precios.get(fila.id);
    // Sin versión o sin precio no hay nada que mostrar; un lugar que esta lectura no entiende deja la promoción afuera (cierra ante la duda).
    if (version === undefined || precio === undefined || precio.precio === null) return [];
    const lugares = lugaresDe(version.id);
    const declarados = componentes.filter((c) => c.version_id === version.id).length;
    if (lugares.length !== declarados || !conjuntoSeOfreceEnLaCarta(lugares, entrada.visibles)) {
      return [];
    }
    return [
      {
        id: fila.id,
        nombre: fila.nombre,
        descripcion: null,
        activo: fila.activo,
        precioBase: { precio: precio.precio, sucursalId: precio.sucursalId },
        grupos: [],
        foto: null,
        fotoVisible: false,
        seccionId,
        lugarEnLaCarta: null,
      },
    ];
  });
}

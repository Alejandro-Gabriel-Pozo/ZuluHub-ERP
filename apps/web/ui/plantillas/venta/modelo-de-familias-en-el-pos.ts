import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { normalizarParaBuscar } from "../../../../../src/capacidades/experiencia/vidriera/busqueda";
import {
  ordenarPorMayorPrecio,
  precioMasBajoDe,
} from "../../../../../src/capacidades/experiencia/vidriera/orden-de-miembros-por-precio";
import { formatearImporte } from "../../patrones/formato-fiscal";
import {
  precioDeLaTarjeta,
  type ProductoDeLaVenta,
  type SeccionDeLaVenta,
  type TextosDeLaVenta,
} from "./modelo-de-venta-rapida";

/**
 * Las familias en el POS (FAM-3) y la búsqueda por secciones de la venta rápida y de la mesa: qué renglones se dibujan en cada sección (un producto suelto o una familia que se despliega), qué precio
 * dice cada tarjeta y qué productos responden a la búsqueda. Solo presentación: el servidor ya dijo quién es miembro de qué familia; acá no se decide nada de la familia ni se calcula dinero.
 * Vive aparte de `modelo-de-venta-rapida.ts` para que ese archivo no pase de 400 líneas.
 */

/**
 * El precio de la tarjeta de una familia cerrada (FAM-3): si TODOS sus productos valen lo mismo, ese precio, como siempre («$ 1.800,00»). Si difieren (o alguno tiene medidas), «desde $ …» con el más
 * bajo (dueño, 17/12/2026, DEC-VEN-112): cada producto aporta su precio de lista o, con medidas, la más barata; los que no tienen precio no aportan; el cero es un precio. Si ninguno tiene precio, `null`.
 * La comparación es decimal exacta (`precioMasBajoDe`), nunca por el texto ya formateado ni con coma flotante.
 */
export function precioDeLaFamilia(
  miembros: readonly ProductoDeLaVenta[],
  textos: TextosDeLaVenta,
): string | null {
  const [primero, ...resto] = miembros.map((p) =>
    p.precio.tipo === "BASE" ? precioDeLaTarjeta(p, textos) : null,
  );
  if (primero === undefined) return null;
  if (primero !== null && resto.every((precio) => precio === primero)) return primero;
  const masBajo = precioMasBajoDe(miembros.flatMap(preciosParaOrdenar));
  return masBajo === null
    ? null
    : texto({}, "ventas.venta.familia_desde", { precio: formatearImporte(masBajo) });
}

/**
 * El precio de un producto DENTRO del desplegable de una familia (FAM-3, como la maqueta `familias.html`: «con el nombre de cada medida»): con medidas, cada una con su precio («Chico $ 900,00 ·
 * Grande $ 1.200,00»; los nombres de las medidas son datos del catálogo); sin medidas, el de la tarjeta de siempre.
 */
export function precioDelMiembro(producto: ProductoDeLaVenta, textos: TextosDeLaVenta): string {
  return producto.variante === null
    ? precioDeLaTarjeta(producto, textos)
    : producto.variante.opciones
        .map((o) => `${o.nombre} ${formatearImporte(o.precio)}`)
        .join(" · ");
}

// ─── Búsqueda y secciones ───────────────────────────────────────────────────────────────────────────────

/** Un renglón de una sección: un producto suelto o una familia que se despliega con sus miembros (FAM-3). */
export type RenglonDelCatalogo =
  | Readonly<{ tipo: "PRODUCTO"; producto: ProductoDeLaVenta }>
  | Readonly<{
      tipo: "FAMILIA";
      familiaId: string;
      nombre: string;
      miembros: readonly ProductoDeLaVenta[];
    }>;

export type GrupoDeSeccion = Readonly<{
  seccion: SeccionDeLaVenta | null;
  productos: readonly ProductoDeLaVenta[];
  /** Los mismos productos como renglones: con «Agrupar en el POS» y sin búsqueda, los miembros de una familia de esa sección se juntan en UN renglón. */
  renglones: readonly RenglonDelCatalogo[];
}>;

/** El nombre con el que se ordena un renglón: sin tildes ni mayúsculas, como la búsqueda. */
const claveDelRenglon = (r: RenglonDelCatalogo): string =>
  normalizarParaBuscar(r.tipo === "PRODUCTO" ? r.producto.nombre : r.nombre);
const idDelRenglon = (r: RenglonDelCatalogo): string =>
  r.tipo === "PRODUCTO" ? r.producto.id : r.familiaId;

/** El orden de los miembros dentro del desplegable: el de la familia (su ficha); a igual lugar, por nombre completo. */
const porPosicionEnLaFamilia = (a: ProductoDeLaVenta, b: ProductoDeLaVenta): number =>
  (a.posicionEnLaFamilia ?? 0) - (b.posicionEnLaFamilia ?? 0) ||
  normalizarParaBuscar(a.nombre).localeCompare(normalizarParaBuscar(b.nombre));

/**
 * Los precios de un producto para ordenar «Mayor precio primero» (0169) y para el «desde» de la tarjeta de la familia: el de lista; con medidas, el de cada medida (vale la más cara: la regla única es `ordenarPorMayorPrecio`). Sin precio
 * (precio abierto o sin cargar) no aporta ninguno y queda al final. Solo ordena: no calcula ni muestra dinero.
 */
const preciosParaOrdenar = (p: ProductoDeLaVenta): readonly string[] =>
  p.precio.tipo === "BASE"
    ? [p.precio.importe]
    : p.precio.tipo === "SEGUN_MEDIDA" && p.variante !== null
      ? p.variante.opciones.map((o) => o.precio)
      : [];

/**
 * Los renglones de UNA sección (FAM-3): los productos de la misma familia que hay en esta sección se juntan en un renglón que se despliega, solo si son dos o más (con uno solo sale suelto
 * con su nombre completo). Una familia con miembros en secciones distintas hace un renglón por sección, con los que viven ahí: nunca esconde un producto de su pestaña. Sin familias en la
 * sección el orden del servidor no se toca; con familias, el renglón de la familia va ordenado por el nombre de la familia entre los sueltos. Dentro del desplegable los miembros salen en el orden de la
 * familia o, si la familia lo pide (el servidor lo dice en `familia.mayorPrecioPrimero`), de mayor a menor precio con la regla única de la carta pública. Es solo presentación: el precio, el stock y el
 * nombre de la cuenta son los de cada producto.
 */
export function renglonesDeLaSeccion(
  productos: readonly ProductoDeLaVenta[],
): readonly RenglonDelCatalogo[] {
  const porFamilia = new Map<string, ProductoDeLaVenta[]>();
  for (const p of productos) {
    if (p.familia === null) continue;
    const lista = porFamilia.get(p.familia.id);
    if (lista === undefined) porFamilia.set(p.familia.id, [p]);
    else lista.push(p);
  }
  // Solo una familia con dos o más productos en esta sección es un renglón; con uno solo, sale suelto.
  const grupos = new Map([...porFamilia].filter(([, miembros]) => miembros.length >= 2));
  if (grupos.size === 0) return productos.map((producto) => ({ tipo: "PRODUCTO", producto }));
  const renglones: RenglonDelCatalogo[] = [];
  const yaPuestas = new Set<string>();
  for (const producto of productos) {
    const familia = producto.familia;
    const miembros = familia === null ? undefined : grupos.get(familia.id);
    if (familia === null || miembros === undefined) {
      renglones.push({ tipo: "PRODUCTO", producto });
    } else if (!yaPuestas.has(familia.id)) {
      yaPuestas.add(familia.id);
      const enElOrdenDeLaFamilia = [...miembros].sort(porPosicionEnLaFamilia);
      renglones.push({
        tipo: "FAMILIA",
        familiaId: familia.id,
        nombre: familia.nombre,
        miembros: familia.mayorPrecioPrimero
          ? ordenarPorMayorPrecio(enElOrdenDeLaFamilia, preciosParaOrdenar)
          : enElOrdenDeLaFamilia,
      });
    }
  }
  return renglones.sort((a, b) => {
    const porNombre = claveDelRenglon(a).localeCompare(claveDelRenglon(b));
    return porNombre === 0 ? idDelRenglon(a).localeCompare(idDelRenglon(b)) : porNombre;
  });
}

/**
 * Los productos que se ven: los que responden a la búsqueda (cada palabra, en cualquier orden y sin importar tildes ni mayúsculas; por nombre completo, nombre en la familia, nombre de la
 * familia, código o código de barras) y a la sección elegida, agrupados por sección en el orden del servidor; los que no tienen sección van al final sin título. Una búsqueda vacía muestra todo.
 * Las secciones sin productos no salen. Con algo escrito en la búsqueda no se agrupa (cada producto suelto con su nombre completo): agrupar es para recorrer, no para buscar.
 */
export function productosVisibles(
  productos: readonly ProductoDeLaVenta[],
  secciones: readonly SeccionDeLaVenta[],
  busqueda: string,
  seccionId: string | null,
): readonly GrupoDeSeccion[] {
  const palabras = normalizarParaBuscar(busqueda).split(" ");
  const buscando = busqueda.trim() !== "";
  const responde = (p: ProductoDeLaVenta) => {
    const donde = normalizarParaBuscar(
      `${p.nombre} ${p.nombreEnLaFamilia ?? ""} ${p.familia?.nombre ?? ""} ${p.codigo ?? ""} ${p.codigoDeBarras ?? ""}`,
    );
    return palabras.every((palabra) => donde.includes(palabra));
  };
  const renglonesDe = (lista: readonly ProductoDeLaVenta[]): readonly RenglonDelCatalogo[] =>
    buscando
      ? lista.map((producto) => ({ tipo: "PRODUCTO", producto }))
      : renglonesDeLaSeccion(lista);
  const grupos: GrupoDeSeccion[] = secciones.map((seccion) => {
    const lista = productos.filter(
      (p) =>
        p.seccionId === seccion.id &&
        (seccionId === null || seccionId === seccion.id) &&
        responde(p),
    );
    return { seccion, productos: lista, renglones: renglonesDe(lista) };
  });
  const conocidas = new Set<string | null>(secciones.map((s) => s.id));
  const sinSeccion = productos.filter(
    (p) => !conocidas.has(p.seccionId) && seccionId === null && responde(p),
  );
  return [
    ...grupos,
    { seccion: null, productos: sinSeccion, renglones: renglonesDe(sinSeccion) },
  ].filter((g) => g.productos.length > 0);
}

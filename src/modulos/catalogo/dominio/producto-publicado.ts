import { armarDestino } from "../../../capacidades/activos/direccion-externa";
import { ANCHO_DE_LA_FOTO_DE_TARJETA } from "../../../capacidades/activos/proveedores-de-imagen";
import type {
  GrupoConRecargos,
  OpcionConRecargo,
} from "../../../capacidades/experiencia/vidriera/precios";
import type { ProductoPublicado } from "../../../puertos/vidriera-publica";
import type { GrupoLeido, OpcionLeida, ProductoLeido } from "./carta-publicada";
import { filaConPrecio } from "./fila-con-precio";

/**
 * Un producto de la carta tal como sale publicado (precio base o tamaños, grupos con sus recargos y la foto), de lo que leyó la carta: mudado tal cual de `carta-publicada.ts` (que está en el tope de
 * líneas por archivo) para que lo usen la carta pública (`armarVidrieraPublicada`) y el precio de un plato en «Carta en línea» (`precio-de-un-plato.ts`, DEC-CAT-048) sin repetir la regla. La sección
 * no cuenta: no se mira.
 */

const CERO = "0";

const opcionConRecargo = (
  nombre: string,
  recargo: string,
  descripcion: string | null = null,
): OpcionConRecargo => ({
  nombre,
  recargo,
  // Solo viaja cuando hay: las lecturas sin ficha salen exactamente como antes.
  ...(descripcion === null ? {} : { descripcion }),
});

/**
 * El recargo de una opción que NO es de tamaño: el propio de la sucursal si lo hay (fila de la sucursal con precio), si no el de la empresa de la última versión.
 * Es la MISMA regla que usa la cotización de la caja (`armarInstantanea`).
 */
function recargoDe(opcion: OpcionLeida): string {
  const propia = opcion.precio;
  return filaConPrecio(propia) && propia.sucursalId !== null
    ? propia.precio
    : opcion.recargoDeLaVersion;
}

function gruposConRecargos(
  grupos: readonly GrupoLeido[],
  incluir: (g: GrupoLeido) => boolean,
): readonly GrupoConRecargos[] {
  return grupos
    .filter((g) => g.opciones.length > 0 && incluir(g))
    .map((g) => ({
      titulo: g.titulo,
      ...(g.apareceEnLaGuia === true ? { enGuia: true } : {}),
      opciones: g.opciones.map((o) =>
        opcionConRecargo(
          o.nombre,
          g.clase === "INCLUIDA" ? CERO : recargoDe(o),
          o.descripcion ?? null,
        ),
      ),
    }));
}

/**
 * Un producto de la carta, o `null` si no sale: sin precio para la carta en esa sucursal. Con tamaños (un grupo de variante), cada tamaño con precio sale con su
 * precio FINAL como recargo sobre un precio base «0» (T-5: evita restas entre precios y recargos negativos; el importe final es el mismo, exacto); si ninguno tiene
 * precio, el producto no sale. Sin tamaños, sale con su precio base. Los grupos obligatorios (la guarnición incluida y los adicionales obligatorios) y los opcionales
 * van aparte; un grupo sin opciones activas se omite.
 */
/** Una foto de una cuenta no declarada (o retirada) NO se muestra: la misma regla del logo (`armarDestino`, defensa en profundidad). */
function fotoPublicada(
  p: Omit<ProductoLeido, "seccionId">,
  cuentasDeImagen: readonly string[],
): ProductoPublicado["foto"] {
  if (p.foto === null) return null;
  if (!armarDestino(p.foto, ANCHO_DE_LA_FOTO_DE_TARJETA, cuentasDeImagen).ok) return null;
  return { partes: p.foto, alt: null, visible: p.fotoVisible };
}

export function productoPublicado(
  p: Omit<ProductoLeido, "seccionId">,
  cuentas: readonly string[],
): ProductoPublicado | null {
  const variante = p.grupos.find((g) => g.clase === "VARIANTE");
  let precioBase: string;
  let tamanos: readonly OpcionConRecargo[] = [];
  if (variante === undefined) {
    if (!filaConPrecio(p.precioBase)) return null;
    precioBase = p.precioBase.precio;
  } else {
    tamanos = variante.opciones.flatMap((o) =>
      filaConPrecio(o.precio) ? [opcionConRecargo(o.nombre, o.precio.precio)] : [],
    );
    if (tamanos.length === 0) return null;
    precioBase = CERO;
  }
  return {
    id: p.id,
    nombre: p.nombre,
    descripcion: p.descripcion,
    agotado: false,
    foto: fotoPublicada(p, cuentas),
    precioBase,
    tamanos,
    obligatorios: gruposConRecargos(p.grupos, (g) => g.clase !== "VARIANTE" && g.esObligatorio),
    adicionales: gruposConRecargos(p.grupos, (g) => g.clase !== "VARIANTE" && !g.esObligatorio),
  };
}

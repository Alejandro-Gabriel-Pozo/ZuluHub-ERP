import type { DiccionarioResuelto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { cantidadConUnidad, textoDeLaUnidad } from "./modelo-de-ordenes";

/**
 * El modelo de vista de «Nueva orden» (maqueta `produccion.html`, 09/11/2026): de lo que ofrece la composición a lo que dibuja el formulario. Puro: sin React ni servidor. Los textos salen del catálogo
 * (ya aprobados: «Producto» de `catalogo.opciones.producto`, «Cantidad a producir», «Abrir orden», «Producir igual», «Cancelar»); no se arma ninguno nuevo. El producto se elige por nombre y su unidad es la
 * del artículo (no se elige): se dice junto a la cantidad. Sin nada para producir, el formulario no se ofrece (la página dice el genérico).
 */

export type ProductoParaElegir = Readonly<{
  id: string;
  nombre: string;
  unidadId: string;
  /** Lo que el sistema cree que quedó de la tanda anterior (texto decimal, mayor que cero), o `null` si no hay saldo para conciliar. */
  saldoTeorico: string | null;
}>;

/** La pregunta de «conciliar al reponer» de un producto con saldo teórico: lo que se pregunta y lo que dicen los registros. Sin saldo, no se pregunta. */
export type ConciliacionDeLaOpcion = Readonly<{ pregunta: string; saldoTeorico: string }>;

export type OpcionDeProducto = Readonly<{
  valor: string;
  etiqueta: string;
  conciliacion: ConciliacionDeLaOpcion | null;
}>;

/**
 * El plural regular de lo que dice el catálogo de unidades, en minúscula y palabra por palabra: termina en vocal, «s» («gramo» → «gramos»); en consonante, «es» («unidad» → «unidades»). Las unidades de
 * stock son todas regulares; no hace falta un texto aparte por cada una (interfaz sobria).
 */
export const enPlural = (nombre: string): string =>
  nombre
    .toLowerCase()
    .split(" ")
    .map((palabra) => (/[aeiouáéíóú]$/.test(palabra) ? `${palabra}s` : `${palabra}es`))
    .join(" ");

/** Una opción por producto, con su unidad entre paréntesis («Masa (Kilogramo)»), en el orden que da el servidor; con saldo teórico, la pregunta de la conciliación con el producto y la unidad dichos. */
export function opcionesDeProducto(
  productos: readonly ProductoParaElegir[],
  d: DiccionarioResuelto = {},
): readonly OpcionDeProducto[] {
  return productos.map((p) => ({
    valor: p.id,
    etiqueta: `${p.nombre} (${textoDeLaUnidad(p.unidadId, d)})`,
    conciliacion:
      p.saldoTeorico === null
        ? null
        : {
            pregunta: texto(d, "produccion.conciliar.pregunta", {
              unidad: enPlural(textoDeLaUnidad(p.unidadId, d)),
              producto: p.nombre,
            }),
            saldoTeorico: texto(d, "produccion.conciliar.saldo_teorico", {
              cantidad: cantidadConUnidad(p.saldoTeorico, p.unidadId, d),
            }),
          },
  }));
}

export type TextosDeNuevaOrden = Readonly<{
  producto: string;
  cantidad: string;
  vence: string;
  abrir: string;
  producirIgual: string;
  cancelar: string;
  /** La respuesta «No sé» de la conciliación al reponer. */
  noSe: string;
}>;

export const textosDeNuevaOrden = (d: DiccionarioResuelto = {}): TextosDeNuevaOrden => ({
  producto: texto(d, "catalogo.opciones.producto"),
  cantidad: texto(d, "produccion.orden.cantidad_a_producir"),
  vence: texto(d, "produccion.cierre.vence"),
  abrir: texto(d, "produccion.accion.abrir_orden"),
  producirIgual: texto(d, "produccion.faltante.producir_igual"),
  cancelar: texto(d, "catalogo.accion.cancelar"),
  noSe: texto(d, "produccion.conciliar.no_se"),
});

import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";

/**
 * El modelo de vista de «Cómo se vende» en la ficha de un producto, SOLO fracciones (dueño, 12/11/2026: «solo 2, 4 y 8»; 14/11/2026: los textos). Puro: sin React ni servidor. Una casilla por porción
 * (2 → ½, 4 → ¼, 8 → ⅛; una o varias a la vez); ninguna marcada es «por unidad». El paso mínimo NO se escribe ni se calcula acá: lo deriva el caso de uso de la porción más fina, y la pantalla solo lo nombra
 * con la fracción de esa porción. Los rótulos ½ ¼ ⅛ ya existen en el vocabulario de la venta (`ventas.cantidad.fraccion_*`, dueño 14/11/2026, fila 117): una regla, un lugar. Qué porciones hay (y
 * que tercios y sextos no) lo dice `PORCIONES_PERMITIDAS` del catálogo, que la ficha trae como `porcionesPermitidas`, no esta pantalla.
 */

const ROTULO_DE_LA_PORCION: Readonly<Record<number, ClaveDeTexto>> = {
  2: "ventas.cantidad.fraccion_1_2",
  4: "ventas.cantidad.fraccion_1_4",
  8: "ventas.cantidad.fraccion_1_8",
};

type PorcionArmada = Readonly<{ porcion: number; rotulo: string; marcada: boolean }>;

export type FormaDeVentaArmada = Readonly<{
  titulo: string;
  porciones: string;
  pasoMinimo: string;
  guardar: string;
  casillas: readonly PorcionArmada[];
  /** Si se puede tocar «Guardar» (el permiso es del servidor: sin él, la oferta lo apaga). */
  puede: boolean;
}>;

/** Las casillas de las porciones que el catálogo permite (las trae la ficha: la UI no importa `src/modulos`), con las que el producto ya ofrece marcadas. */
export function armarLaFormaDeVenta(
  porcionesPermitidas: readonly number[],
  porcionesOfrecidas: readonly number[],
  puede: boolean,
  d: DiccionarioResuelto = {},
): FormaDeVentaArmada {
  return {
    titulo: texto(d, "catalogo.forma.titulo"),
    porciones: texto(d, "catalogo.forma.porciones"),
    pasoMinimo: texto(d, "catalogo.forma.paso"),
    guardar: texto(d, "catalogo.accion.guardar"),
    casillas: porcionesPermitidas.map((porcion) => ({
      porcion,
      rotulo: texto(d, ROTULO_DE_LA_PORCION[porcion] as ClaveDeTexto),
      marcada: porcionesOfrecidas.includes(porcion),
    })),
    puede,
  };
}

/** La fracción del paso mínimo hoy: la de la porción más fina que se ofrece; `null` si no se ofrecen fracciones (por unidad). */
export function rotuloDelPaso(
  porcionesOfrecidas: readonly number[],
  d: DiccionarioResuelto = {},
): string | null {
  if (porcionesOfrecidas.length === 0) return null;
  const masFina = Math.max(...porcionesOfrecidas);
  const clave = ROTULO_DE_LA_PORCION[masFina];
  return clave === undefined ? null : texto(d, clave);
}

/**
 * Las porciones marcadas en el formulario (cada casilla marcada manda su valor, la desmarcada no manda nada). Lo que no es un entero de texto sale como `NaN` y el servidor lo rechaza entero (lista de
 * permitidos de la entrada): acá no se filtra nada.
 */
export function porcionesDelFormulario(datos: FormData): number[] {
  return datos
    .getAll("porciones")
    .map((valor) => (typeof valor === "string" && /^\d{1,3}$/.test(valor) ? Number(valor) : NaN));
}

import {
  errorDeCodigo,
  type ErrorPublico,
} from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { RUTA_DE_PRODUCTOS } from "./filtros-de-productos";
import { armarLasOpcionesDeAltaRapida, type OpcionesDeAltaRapida } from "./modelo-de-alta-rapida";

/**
 * El modelo de vista de la carga rápida de productos (DEC-PRO-013; maqueta `hoja-de-ingredientes.html`): una pantalla con una fila por producto («¿Qué es?», «Nombre» y «Unidad»; «Materia prima» y
 * «Unidad» de partida), «Agregar» suma una fila y «Guardar» da de alta todas con el alta rápida de siempre. Puro: sin React ni servidor. Una fila con error queda con el mismo mensaje del alta y las
 * demás se guardan igual; una que se guardó sale de la lista; una que se guardó pero quedó sin controlar el stock se queda con ese aviso. Cada fila lleva su clave de creación (el `id` del producto,
 * que el servidor valida): repetir «Guardar» no duplica nada. Las filas sin nombre no se mandan. Qué es válido lo decide el servidor: acá no se valida nada.
 */

export const RUTA_DE_LA_CARGA_RAPIDA = `${RUTA_DE_PRODUCTOS}/carga-rapida`;

export type TextosDeLaCargaRapida = Readonly<{
  queEs: string;
  nombre: string;
  unidad: string;
  agregar: string;
  guardar: string;
  quitar: string;
  sinControlDeStock: string;
}>;

export type CargaRapidaArmada = Readonly<{
  titulo: string;
  textos: TextosDeLaCargaRapida;
  opciones: OpcionesDeAltaRapida;
}>;

export function armarLaCargaRapida(d: DiccionarioResuelto = {}): CargaRapidaArmada {
  return {
    titulo: texto(d, "catalogo.lista.carga_rapida"),
    textos: {
      queEs: texto(d, "catalogo.lista.que_es"),
      nombre: texto(d, "catalogo.dato.nombre"),
      unidad: texto(d, "catalogo.dato.unidad"),
      agregar: texto(d, "compras.ficha.agregar"),
      guardar: texto(d, "catalogo.accion.guardar"),
      quitar: texto(d, "catalogo.accion.quitar"),
      sinControlDeStock: texto(d, "receta.edicion.sin_control_de_stock"),
    },
    opciones: armarLasOpcionesDeAltaRapida(d),
  };
}

/** «Carga rápida» en la lista de productos: el enlace SOLO si el servidor ya resolvió que la persona puede crear (`productos.crear`). Todo lo que no sea exactamente `true` no lo muestra (nace cerrado); ocultar no es autorizar. */
export function armarElEnlaceDeCargaRapida(
  puedeCrear: boolean | undefined,
  d: DiccionarioResuelto = {},
): Readonly<{ href: string; texto: string }> | null {
  return puedeCrear === true
    ? { href: RUTA_DE_LA_CARGA_RAPIDA, texto: texto(d, "catalogo.lista.carga_rapida") }
    : null;
}

/** Una fila de la pantalla: lo que se escribió, su clave de creación y cómo quedó el último «Guardar». */
export type FilaDeLaCarga = Readonly<{
  /** La identidad de la fila en la pantalla (no viaja). */
  clave: string;
  /** La clave de creación: el `id` del producto. La misma mientras la fila siga en pantalla. */
  claveDeCreacion: string;
  clase: string;
  nombre: string;
  unidad: string;
  /** El error del último «Guardar» para esta fila, ya traducido. */
  error: ErrorPublico | null;
  /** Se guardó, pero la clase lleva stock y no quedó controlada. */
  sinControlar: boolean;
}>;

export const filaEnBlanco = (
  clave: string,
  claveDeCreacion: string,
  opciones: Pick<OpcionesDeAltaRapida, "claseInicial" | "unidadInicial">,
): FilaDeLaCarga => ({
  clave,
  claveDeCreacion,
  clase: opciones.claseInicial,
  nombre: "",
  unidad: opciones.unidadInicial,
  error: null,
  sinControlar: false,
});

/** Las filas que se mandan: las que tienen nombre (una sin nombre es una fila que nadie llenó). */
export const filasParaEnviar = (filas: readonly FilaDeLaCarga[]): readonly FilaDeLaCarga[] =>
  filas.filter((f) => f.nombre.trim() !== "");

/** Lo que viaja por cada fila: solo estas cuatro claves; la empresa y la persona las pone el servidor. */
export const pedidoDeLaFila = (f: FilaDeLaCarga) => ({
  claveDeCreacion: f.claveDeCreacion,
  claseDeUso: f.clase,
  unidadBaseId: f.unidad,
  nombre: f.nombre,
});

/** El resultado del servidor por cada fila mandada, en el mismo orden. */
export type ResultadoDeFilaDeLaCarga = Readonly<
  { error: ErrorPublico } | { error: null; producto: Readonly<{ sinControlar: boolean }> }
>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/**
 * Aplica lo que contestó el servidor: la fila que se guardó sale de la pantalla (salvo que haya quedado sin controlar el stock: se queda con el aviso), la que falló queda con su error y las que no
 * se mandaron (en blanco) no cambian. Si el servidor contestó de menos, la fila sin respuesta queda con el genérico: nada se da por guardado sin que el servidor lo haya dicho.
 */
export function aplicarLosResultados(
  filas: readonly FilaDeLaCarga[],
  enviadas: readonly FilaDeLaCarga[],
  resultados: readonly ResultadoDeFilaDeLaCarga[],
): readonly FilaDeLaCarga[] {
  const porClave = new Map(enviadas.map((f, i) => [f.clave, resultados[i]] as const));
  return filas.flatMap((f): FilaDeLaCarga[] => {
    if (!porClave.has(f.clave)) return [f];
    const r = porClave.get(f.clave);
    if (r === undefined) return [{ ...f, error: GENERICO, sinControlar: false }];
    if (r.error !== null) return [{ ...f, error: r.error, sinControlar: false }];
    return r.producto.sinControlar ? [{ ...f, error: null, sinControlar: true }] : [];
  });
}

import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { LARGO_MAXIMO_DEL_CODIGO_DE_PRODUCTO } from "../../../../../src/primitivas/texto/codigo-de-producto";
import { RUTA_DE_PRODUCTOS } from "./filtros-de-productos";

/**
 * El modelo de vista de «Códigos de producto» (17/12/2026): la pantalla que lista los productos activos SIN código, con un campo de código por fila y un solo «Guardar». Puro: sin React ni servidor.
 * Solo se mandan las filas con algo escrito (sin los espacios de los costados); las vacías no se tocan. Qué es un código válido, repetido o ya cargado lo decide el servidor: acá no se valida nada.
 * Las que se guardaron salen de la pantalla; cada una que no, queda con su motivo, con textos ya aprobados.
 */

export const RUTA_DE_LOS_CODIGOS = `${RUTA_DE_PRODUCTOS}/codigos`;

/** Cómo termina una fila, tal como la devuelve el servidor. */
export type ResultadoDeCodigo = "GUARDADO" | "YA_TENIA" | "REPETIDO" | "INVALIDO" | "NO_ENCONTRADO";

export type CodigosArmados = Readonly<{
  titulo: string;
  textos: Readonly<{
    codigo: string;
    guardar: string;
    sinResultados: string;
    yaTenia: string;
    repetido: string;
    generico: string;
  }>;
  /** El tope de caracteres que admite el navegador (el de la primitiva del código: ayuda, no validación). */
  largoMaximo: number;
}>;

export function armarLosCodigos(d: DiccionarioResuelto = {}): CodigosArmados {
  return {
    titulo: texto(d, "catalogo.codigos.titulo"),
    textos: {
      codigo: texto(d, "catalogo.dato.codigo_interno"),
      guardar: texto(d, "catalogo.accion.guardar"),
      sinResultados: texto(d, "catalogo.lista.sin_resultados"),
      yaTenia: texto(d, "catalogo.codigos.ya_tenia"),
      repetido: texto(d, "catalogo.error.codigo_repetido"),
      generico: texto(d, "catalogo.error.accion_no_permitida"),
    },
    largoMaximo: LARGO_MAXIMO_DEL_CODIGO_DE_PRODUCTO,
  };
}

/** «Códigos de producto» en la lista de productos: el enlace SOLO si el servidor ya resolvió que la persona puede editar (`productos.editar`). Todo lo que no sea exactamente `true` no lo muestra (nace cerrado). */
export function armarElEnlaceDeLosCodigos(
  puedeEditar: boolean | undefined,
  d: DiccionarioResuelto = {},
): Readonly<{ href: string; texto: string }> | null {
  return puedeEditar === true
    ? { href: RUTA_DE_LOS_CODIGOS, texto: texto(d, "catalogo.codigos.titulo") }
    : null;
}

export type FilaParaEnviar = Readonly<{ productoId: string; codigo: string }>;

/** Las filas con algo escrito, en el orden de la pantalla y con el código sin espacios de los costados. Las vacías no se mandan. */
export function filasParaEnviar(
  productos: readonly Readonly<{ id: string }>[],
  valores: Readonly<Record<string, string>>,
): readonly FilaParaEnviar[] {
  const filas: FilaParaEnviar[] = [];
  for (const p of productos) {
    const codigo = (valores[p.id] ?? "").trim();
    if (codigo !== "") filas.push({ productoId: p.id, codigo });
  }
  return filas;
}

/** El mensaje de una fila que NO se guardó (`null` si se guardó). «Ya tenía código» y el repetido tienen texto propio; lo demás, el genérico. */
export function mensajeDeLaFila(
  resultado: ResultadoDeCodigo,
  textos: CodigosArmados["textos"],
): string | null {
  switch (resultado) {
    case "GUARDADO":
      return null;
    case "YA_TENIA":
      return textos.yaTenia;
    case "REPETIDO":
      return textos.repetido;
    case "INVALIDO":
    case "NO_ENCONTRADO":
      return textos.generico;
  }
}

/**
 * Lo que queda después de «Guardar»: lo escrito de las filas guardadas se borra y cada fila no guardada conserva lo escrito y su motivo. Los resultados vienen en el orden de lo enviado.
 */
export function aplicarLosResultados(
  valores: Readonly<Record<string, string>>,
  enviadas: readonly FilaParaEnviar[],
  resultados: readonly ResultadoDeCodigo[],
): Readonly<{ valores: Record<string, string>; motivos: Record<string, ResultadoDeCodigo> }> {
  const nuevos = { ...valores };
  const motivos: Record<string, ResultadoDeCodigo> = {};
  enviadas.forEach((fila, i) => {
    const resultado = resultados[i];
    if (resultado === undefined) return;
    if (resultado === "GUARDADO") delete nuevos[fila.productoId];
    else motivos[fila.productoId] = resultado;
  });
  return { valores: nuevos, motivos };
}

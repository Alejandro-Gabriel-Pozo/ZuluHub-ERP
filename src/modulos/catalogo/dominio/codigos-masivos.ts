import { codigoDeProductoDesdeTexto } from "../../../primitivas/texto/codigo-de-producto";
import { esUuid } from "./identificadores";

/**
 * La asignación masiva de códigos de producto (DEC-PRO, 17/12/2026): lo PURO de decidir qué pasa con cada fila de un lote. Sin base, sin reloj y sin azar: el caso de uso le da lo que leyó
 * (los productos del lote y los códigos que ya usa la empresa) y recibe, por fila, qué se escribe y qué se devuelve.
 *
 * Reglas (cada una con su prueba en `codigos-masivos.test.ts`):
 *  - Solo se COMPLETAN códigos vacíos: un producto con código nunca se pisa. Si ya tiene EXACTAMENTE el pedido es `GUARDADO` (repetir el lote no cambia nada ni falla); si tiene OTRO es `YA_TENIA`.
 *  - Un código nuevo no puede repetir otro de la empresa SIN distinguir mayúsculas («A1» y «a1» son el mismo código para quien asigna), aunque el índice único de la base sí las distinga (hoy puede haber
 *    pares así en datos viejos; cerrar el índice es una decisión aparte). Dentro del lote, dos filas con el mismo código (sin distinguir mayúsculas) se rechazan LAS DOS: ninguna se escribe.
 *  - Lista de permitidos del formato: el de `producto.codigo` (`codigoDeProductoDesdeTexto`), sin recortar ni corregir lo que llega.
 *  - Un lote vacío o con más de `MAXIMO_DE_FILAS_POR_LOTE` filas, o con el mismo producto dos veces, no es un lote: se rechaza entero antes de leer nada.
 * Previene: dos lotes o dos filas que dan «A1» y «a1» al mismo tiempo, un código pisado en silencio y un lote gigante que tome la transacción por demasiado tiempo.
 */

/** El tope de filas de un lote: lo valida el servidor (la pantalla pagina antes de llegar a él). Una sola constante: ningún otro archivo escribe este número. */
export const MAXIMO_DE_FILAS_POR_LOTE = 200;

export type FilaDeCodigo = Readonly<{ productoId: string; codigo: string }>;

/** Qué pasó con una fila. `GUARDADO` incluye «ya tenía exactamente ese código». */
export type ResultadoDeFila = "GUARDADO" | "YA_TENIA" | "REPETIDO" | "INVALIDO" | "NO_ENCONTRADO";

/** Lo que el caso de uso leyó de un producto del lote (`null`: no existe en la empresa, o está inactivo). */
export type ProductoDelLote = Readonly<{ id: string; codigo: string | null }>;

export type CodigoEnUso = Readonly<{ productoId: string; codigo: string }>;

export type PlanDeCodigos = Readonly<{
  /** El resultado de cada fila, en el orden en que llegaron. */
  resultados: readonly ResultadoDeFila[];
  /** Lo que hay que escribir: solo las filas `GUARDADO` que no tenían ya ese código. */
  porEscribir: readonly FilaDeCodigo[];
}>;

/** El código para comparar entre sí: sin distinguir mayúsculas. */
export const claveDelCodigo = (codigo: string): string => codigo.toLowerCase();

/** ¿Es un lote que se puede procesar? (cantidad y productos sin repetir). Lo que falla acá se rechaza ENTERO. */
export function loteAdmitido(filas: readonly FilaDeCodigo[]): boolean {
  if (filas.length === 0 || filas.length > MAXIMO_DE_FILAS_POR_LOTE) return false;
  const productos = new Set(filas.map((f) => f.productoId));
  return productos.size === filas.length;
}

/**
 * Decide cada fila. `productos` son los del lote que existen y están activos en la empresa; `enUso` son TODOS los códigos de la empresa (para repetidos contra otro producto).
 */
export function planearCodigos(
  filas: readonly FilaDeCodigo[],
  productos: ReadonlyMap<string, ProductoDelLote>,
  enUso: readonly CodigoEnUso[],
): PlanDeCodigos {
  // Cuántas filas del lote piden cada código (sin distinguir mayúsculas): más de una las rechaza a todas.
  const pedidos = new Map<string, number>();
  for (const f of filas) {
    if (!codigoDeProductoDesdeTexto(f.codigo).ok) continue;
    const clave = claveDelCodigo(f.codigo);
    pedidos.set(clave, (pedidos.get(clave) ?? 0) + 1);
  }
  const usadosPorOtro = new Map<string, string[]>();
  for (const u of enUso) {
    const clave = claveDelCodigo(u.codigo);
    usadosPorOtro.set(clave, [...(usadosPorOtro.get(clave) ?? []), u.productoId]);
  }
  const resultados: ResultadoDeFila[] = [];
  const porEscribir: FilaDeCodigo[] = [];
  for (const f of filas) {
    const resultado = decidir(f, productos, pedidos, usadosPorOtro);
    resultados.push(resultado.resultado);
    if (resultado.escribe) porEscribir.push(f);
  }
  return { resultados, porEscribir };
}

function decidir(
  f: FilaDeCodigo,
  productos: ReadonlyMap<string, ProductoDelLote>,
  pedidos: ReadonlyMap<string, number>,
  usadosPorOtro: ReadonlyMap<string, readonly string[]>,
): Readonly<{ resultado: ResultadoDeFila; escribe: boolean }> {
  if (!codigoDeProductoDesdeTexto(f.codigo).ok) return { resultado: "INVALIDO", escribe: false };
  const producto = esUuid(f.productoId) ? productos.get(f.productoId) : undefined;
  if (producto === undefined) return { resultado: "NO_ENCONTRADO", escribe: false };
  if (producto.codigo !== null) {
    // Ya tiene código: nunca se pisa. Exactamente el pedido es repetir lo mismo (éxito); otro es «ya tenía».
    return producto.codigo === f.codigo
      ? { resultado: "GUARDADO", escribe: false }
      : { resultado: "YA_TENIA", escribe: false };
  }
  const clave = claveDelCodigo(f.codigo);
  if ((pedidos.get(clave) ?? 0) > 1) return { resultado: "REPETIDO", escribe: false };
  const otros = (usadosPorOtro.get(clave) ?? []).filter((id) => id !== f.productoId);
  if (otros.length > 0) return { resultado: "REPETIDO", escribe: false };
  return { resultado: "GUARDADO", escribe: true };
}

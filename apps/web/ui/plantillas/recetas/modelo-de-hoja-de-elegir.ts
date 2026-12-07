import { claveDeNombre } from "../../../../../src/primitivas/texto/nombre-de-producto";

/**
 * El modelo de la hoja de elegir de la receta (maqueta aprobada `receta.html`, 15/11/2026, `vHoja` y `listaIng`; DEC-PRO-010): una lista con «Buscar», agrupada por clase, de la que se elige UNA fila.
 * Sirve para el ingrediente y, igual, para el «Producto» de una receta nueva. Puro: sin React ni servidor. La búsqueda filtra la lista que ya está cargada: el nombre CONTIENE lo escrito, sin
 * distinguir mayúsculas (la misma clave que usa el servidor para comparar nombres), y un buscador vacío muestra todo. Nada se esconde por el filtro de otra cosa: una fila que pertenece a un
 * grupo que la lista no declara no desaparece, queda en un grupo aparte sin rótulo (falla abierta a la vista, cerrada a la elección: elegir lo valida el servidor).
 */

export type OpcionDeLaHoja = Readonly<{
  /** Lo que se devuelve al elegir (un id que el servidor ya conoce). */
  valor: string;
  nombre: string;
  /** La unidad fija del ingrediente, a la derecha de la fila; sin unidad (el producto) no se muestra nada. */
  unidad?: string | undefined;
  /** La clave del grupo al que pertenece (la clase); sin grupo va en el grupo sin rótulo. */
  grupo?: string | undefined;
}>;

export type GrupoDeclarado = Readonly<{ clave: string; rotulo: string }>;

type FilaDeLaHoja = Readonly<{ valor: string; nombre: string; unidad: string | null }>;

export type GrupoDeLaHoja = Readonly<{
  clave: string;
  /** El título del grupo; `null` en el grupo sin rótulo (la lista plana del producto). */
  rotulo: string | null;
  filas: readonly FilaDeLaHoja[];
}>;

const SIN_GRUPO = "";

/** Los grupos con filas, en el orden que se declaró, con las filas que contienen lo escrito en el orden en que llegaron (el servidor las ordena por nombre). Sin coincidencias: lista vacía. */
export function armarLaHoja(
  opciones: readonly OpcionDeLaHoja[],
  consulta: string,
  grupos: readonly GrupoDeclarado[],
): readonly GrupoDeLaHoja[] {
  const buscada = claveDeNombre(consulta.trim());
  // El buscador vacío muestra todo: todo nombre «contiene» el texto vacío.
  const coinciden = opciones.filter((o) => claveDeNombre(o.nombre).includes(buscada));
  const declaradas = new Set<string | undefined>(grupos.map((g) => g.clave));
  const filaDe = (o: OpcionDeLaHoja): FilaDeLaHoja => ({
    valor: o.valor,
    nombre: o.nombre,
    unidad: o.unidad ?? null,
  });
  const armados: GrupoDeLaHoja[] = grupos.map((g) => ({
    clave: g.clave,
    rotulo: g.rotulo,
    filas: coinciden.filter((o) => o.grupo === g.clave).map(filaDe),
  }));
  // Sin grupo, o de un grupo que nadie declaró: la lista sin rótulo, a continuación.
  const sueltas = coinciden.filter((o) => !declaradas.has(o.grupo));
  return [...armados, { clave: SIN_GRUPO, rotulo: null, filas: sueltas.map(filaDe) }].filter(
    (g) => g.filas.length > 0,
  );
}

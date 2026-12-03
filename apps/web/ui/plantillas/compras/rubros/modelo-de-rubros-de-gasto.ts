/**
 * El modelo de vista de «Rubros de gasto» (Compras GS-1). Puro: sin React ni servidor. No decide quién puede crear ni desactivar (el servidor rechaza) ni qué nombre vale (lo decide la primitiva del nombre
 * dentro del caso de uso): solo dice qué se dibuja.
 */

export type RubroDeLaLista = Readonly<{
  id: string;
  nombre: string;
  activo: boolean;
  /** La versión que se vio: la liga la página a «Desactivar» (no viaja en un campo). */
  version: number;
}>;

export type TextosDeRubrosDeGasto = Readonly<{
  titulo: string;
  /** Rotula el campo del nombre de un rubro nuevo. */
  nuevo: string;
  /** El botón que da de alta (el «Guardar» que ya existe). */
  guardar: string;
  desactivar: string;
  /** La marca de un rubro desactivado (el «Desactivado» que ya existe). */
  desactivado: string;
}>;

/** Los rubros a dibujar: los activos primero y los desactivados al final, cada grupo en el orden por nombre que trae el servidor. */
export function rubrosEnOrdenDeLista(rubros: readonly RubroDeLaLista[]): readonly RubroDeLaLista[] {
  return [...rubros.filter((r) => r.activo), ...rubros.filter((r) => !r.activo)];
}

/** Con el campo vacío o en blanco no se ofrece guardar (la validez la decide el servidor). */
export function sePuedeGuardarElRubro(nombre: string): boolean {
  return nombre.trim() !== "";
}

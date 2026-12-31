import { normalizarParaBusqueda } from "../../clientes/publico";

/** Lo que una habitación dice de su titular. */
export type TitularDeHabitacion = Readonly<{
  titular: string;
  documentoTipo: string | null;
  documentoNumero: string | null;
}>;

/** El nombre como se compara: minúsculas, sin tildes y con los espacios colapsados (criterio del dueño; igualdad exacta, sin parecidos). */
export const nombreComparable = (nombre: string): string =>
  normalizarParaBusqueda(nombre).replace(/\s+/g, " ").trim();

const documento = (h: TitularDeHabitacion): string | null =>
  h.documentoTipo === null || h.documentoNumero === null
    ? null
    : `${h.documentoTipo}:${h.documentoNumero.replace(/[\s.-]/g, "").toUpperCase()}`;

/**
 * ¿Las dos habitaciones son de la misma persona? Con documento en las dos, decide el documento; si no, el nombre del titular. Se usa para vincular sola una ficha a otra habitación: el vínculo no se
 * cambia después, así que ante la duda es otra persona (queda una ficha aparte).
 */
export function esLaMismaPersona(a: TitularDeHabitacion, b: TitularDeHabitacion): boolean {
  const [deA, deB] = [documento(a), documento(b)];
  return deA !== null && deB !== null
    ? deA === deB
    : nombreComparable(a.titular) === nombreComparable(b.titular);
}

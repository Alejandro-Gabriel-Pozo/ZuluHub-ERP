/**
 * Apoyo de `uuid-v7-tablas-nuevas.test.ts`: regla «UUID v7 solo para tablas nuevas» (dueño, 13/12/2026,
 * «Si vamos con esas dos cosas, uuidv7 y lo del object.keys»). Desde `CORTE_UUID_V7` (incluida), un
 * `CREATE TABLE` que agrega una columna `id uuid` con `DEFAULT gen_random_uuid()` tiene que usar
 * `DEFAULT uuidv7()`. Las migraciones anteriores al corte y cualquier `ALTER TABLE` (no crean una
 * tabla) quedan fuera: esto NUNCA reescribe el id de una tabla existente, solo mira tablas nuevas.
 */

/** Primera migración a la que se le exige `uuidv7()` en una tabla nueva; las anteriores no se tocan. */
export const CORTE_UUID_V7 = "0180";

const LINEA_ID_CON_V4 = /^[ \t]*id[ \t]+uuid\b[^,\n]*\bDEFAULT[ \t]+gen_random_uuid\(\)/im;

type BloqueDeTabla = Readonly<{ tabla: string; cuerpo: string }>;

/** Cada `CREATE TABLE <tabla> ( ... )` del archivo, con su lista de columnas como texto (paréntesis balanceados: un DEFAULT con paréntesis adentro no corta el bloque antes de tiempo). */
function bloquesDeCreateTable(sql: string): BloqueDeTabla[] {
  const bloques: BloqueDeTabla[] = [];
  const patron = /CREATE[ \t]+TABLE[ \t]+(?:IF[ \t]+NOT[ \t]+EXISTS[ \t]+)?([a-z0-9_]+)[ \t]*\(/gi;
  let encontrado: RegExpExecArray | null;
  while ((encontrado = patron.exec(sql)) !== null) {
    const inicioDelParentesis = encontrado.index + encontrado[0].length - 1;
    let profundidad = 0;
    let i = inicioDelParentesis;
    for (; i < sql.length; i++) {
      if (sql[i] === "(") profundidad++;
      else if (sql[i] === ")") {
        profundidad--;
        if (profundidad === 0) break;
      }
    }
    bloques.push({ tabla: encontrado[1] as string, cuerpo: sql.slice(inicioDelParentesis + 1, i) });
  }
  return bloques;
}

/** Todos los problemas de la regla; vacío = cumple. `archivosHoy` es nombre de archivo (`NNNN_...sql`) → su contenido. */
export function problemasDeUuidV7(archivosHoy: ReadonlyMap<string, string>): string[] {
  const problemas: string[] = [];
  for (const [nombre, sql] of archivosHoy) {
    const numero = nombre.slice(0, 4);
    if (numero < CORTE_UUID_V7) continue;
    for (const { tabla, cuerpo } of bloquesDeCreateTable(sql)) {
      if (LINEA_ID_CON_V4.test(cuerpo)) {
        problemas.push(
          `${nombre}: CREATE TABLE ${tabla} usa DEFAULT gen_random_uuid() en la columna id; desde ${CORTE_UUID_V7} una tabla NUEVA usa DEFAULT uuidv7() (dueño, 13/12/2026).`,
        );
      }
    }
  }
  return problemas;
}

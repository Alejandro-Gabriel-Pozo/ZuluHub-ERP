import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { PATRON_DE_ARCHIVO, checksumDeMigracion } from "../../src/adaptadores/postgres/migraciones";

/**
 * Vuelve a aplicar, A MANO, las migraciones de la carpeta que no están registradas (típicamente la que una prueba acaba de revertir: la reversión borra su fila del registro).
 * Es lo que hace un operador con el SQL revisado cuando ya hay otras migraciones POSTERIORES registradas: el ejecutor las rechaza a propósito (H-BASE-08, «retrasada»), y no
 * tiene una opción para saltearse esa cerradura. Cada migración va en su transacción con su fila de registro y su checksum, igual que el ejecutor. Devuelve las que aplicó, en orden.
 * Solo para pruebas: vive en `test/`, no en `src/`.
 */
export async function reaplicarMigraciones(urlDirecta: string, carpeta: string): Promise<string[]> {
  const archivos = (await readdir(carpeta)).filter((n) => PATRON_DE_ARCHIVO.test(n)).sort();
  const cliente = new pg.Client({ connectionString: urlDirecta });
  await cliente.connect();
  try {
    const registradas = new Set(
      (await cliente.query<{ nombre: string }>("SELECT nombre FROM migracion")).rows.map(
        (r) => r.nombre,
      ),
    );
    const aplicadas: string[] = [];
    for (const nombre of archivos) {
      if (registradas.has(nombre)) continue;
      const sql = (await readFile(join(carpeta, nombre), "utf8")).replaceAll("\r\n", "\n");
      await cliente.query("BEGIN");
      try {
        await cliente.query(sql);
        await cliente.query("INSERT INTO migracion (nombre, checksum) VALUES ($1, $2)", [
          nombre,
          checksumDeMigracion(sql),
        ]);
        await cliente.query("COMMIT");
      } catch (error) {
        await cliente.query("ROLLBACK");
        throw error;
      }
      aplicadas.push(nombre);
    }
    return aplicadas;
  } finally {
    await cliente.end();
  }
}

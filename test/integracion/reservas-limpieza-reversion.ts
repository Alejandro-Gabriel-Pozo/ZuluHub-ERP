import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";

/** La limpieza (0470 y 0471) cuelga de la habitación, la estadía y los armados: las pruebas de reversión de esas migraciones la quitan antes y la vuelven a poner al final. */
export const MIGRACIONES_DE_LIMPIEZA = [
  "0470_limpieza_de_habitaciones.sql",
  "0471_candado_de_ingreso_sin_limpieza.sql",
] as const;

const carpeta = join(import.meta.dirname, "../../migraciones");
const correr = async (c: pg.Client, archivo: string) => {
  await c.query(await readFile(join(carpeta, archivo), "utf8"));
};

export async function revertirLaLimpieza(c: pg.Client): Promise<void> {
  await correr(c, "reversiones/0471_revertir_candado_de_ingreso_sin_limpieza.sql");
  await correr(c, "reversiones/0470_revertir_limpieza_de_habitaciones.sql");
}

export async function aplicarLaLimpieza(c: pg.Client): Promise<void> {
  for (const archivo of MIGRACIONES_DE_LIMPIEZA) await correr(c, archivo);
}

import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";

/**
 * La migración de los renglones pactados y su reversión, buscadas por el NOMBRE y no por el número: el número definitivo se asigna al mergear en orden de llegada y las pruebas no lo repiten.
 */
function archivoDe(carpeta: string, sufijo: string): string {
  const hallados = readdirSync(join(CARPETA_DE_MIGRACIONES, carpeta)).filter((a) =>
    a.endsWith(sufijo),
  );
  if (hallados.length !== 1) throw new Error(`se esperaba un solo archivo *${sufijo}`);
  return join(carpeta, hallados[0] as string);
}

export const MIGRACION_DE_RENGLONES = archivoDe(".", "_renglones_pactados.sql");
export const REVERSION_DE_RENGLONES = archivoDe("reversiones", "_revertir_renglones_pactados.sql");

const leer = (archivo: string): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");

/** Cuelgan de la estadía y de las tarifas: las pruebas de reversión de lo anterior los quitan primero y los vuelven a poner al final. */
export const revertirLosRenglones = () => leer(REVERSION_DE_RENGLONES);
export const aplicarLosRenglones = () => leer(MIGRACION_DE_RENGLONES);

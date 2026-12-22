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

const MIGRACION_DE_RENGLONES = archivoDe(".", "_renglones_pactados.sql");
const REVERSION_DE_RENGLONES = archivoDe("reversiones", "_revertir_renglones_pactados.sql");

const leer = (archivo: string): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");

const MIGRACION_DE_CONCEPTOS = archivoDe(".", "_conceptos_de_tarifa_y_precio_por_armado.sql");
const REVERSION_DE_CONCEPTOS = archivoDe("reversiones", "_revertir_conceptos_de_tarifa.sql");

/**
 * Cuelgan de la estadía y de las tarifas: las pruebas de reversión de lo anterior los quitan primero y los vuelven a poner al final. Los conceptos de tarifa (que amplían restricciones de los
 * renglones y cuelgan de los armados) se quitan antes que ellos y se vuelven a poner después.
 */
export const revertirLosRenglones = async () =>
  `${await leer(REVERSION_DE_CONCEPTOS)}\n${await leer(REVERSION_DE_RENGLONES)}`;
export const aplicarLosRenglones = async () =>
  `${await leer(MIGRACION_DE_RENGLONES)}\n${await leer(MIGRACION_DE_CONCEPTOS)}`;

/** Los conceptos de tarifa referencian los armados: quien revierte los armados los quita antes y los vuelve a poner al final. */
export const revertirLosConceptos = () => leer(REVERSION_DE_CONCEPTOS);
export const aplicarLosConceptos = () => leer(MIGRACION_DE_CONCEPTOS);

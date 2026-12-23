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

const MIGRACION_DE_LA_CUENTA = archivoDe(".", "_cuenta_de_la_estadia.sql");
const REVERSION_DE_LA_CUENTA = archivoDe("reversiones", "_revertir_cuenta_de_la_estadia.sql");

const leer = (archivo: string): Promise<string> =>
  readFile(join(CARPETA_DE_MIGRACIONES, archivo), "utf8");

/** Cuelgan de la estadía y de las tarifas: las pruebas de reversión de lo anterior los quitan primero y los vuelven a poner al final. */
export const revertirLosRenglones = async () =>
  `${await revertirLaCuenta()}\n${await leer(REVERSION_DE_RENGLONES)}`;
export const aplicarLosRenglones = async () =>
  `${await leer(MIGRACION_DE_RENGLONES)}\n${await aplicarLaCuenta()}`;

/** La cuenta de la estadía cuelga de los renglones: se quita antes y se pone después. */
const revertirLaCuenta = () => leer(REVERSION_DE_LA_CUENTA);
const aplicarLaCuenta = () => leer(MIGRACION_DE_LA_CUENTA);
